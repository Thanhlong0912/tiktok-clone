# Thiết kế hệ thống

Ngày 26/12/2026. Tài liệu này có hai phần: kiến trúc để lớn lên theo từng giai đoạn, và
phiên bản tối giản đã xây. Quy tắc chia lớp trong mã nguồn nằm ở [architecture.md](architecture.md).

## 1. Bài toán

App có 258 bài và 34 tài khoản, chạy trên một Postgres có 60 kết nối. Thứ hỏng trước khi
tăng trưởng nhanh không phải dung lượng, mà là ba chỗ có chi phí tăng theo độ nổi tiếng:

| Tải | Trước đây | Hệ quả khi một bài viral |
|---|---|---|
| Khách chưa đăng nhập mở link | Mỗi trang gọi thẳng database 3 đến 9 lần | Hết kết nối, người đã đăng nhập cũng hỏng theo |
| Lượt xem | Mỗi lượt khóa và sửa dòng của bài đó | Mọi người xếp hàng ở một khóa, kể cả người đang like |
| Tính điểm | Đọc lại mọi lượt xem của bài, 2 phút một lần | Càng nhiều người xem càng chậm |

Nguyên tắc: giữ một database và một repo đến khi số đo cho thấy không đủ. Chưa tách
microservice, chưa thêm Redis hay Kafka, vì mỗi thứ đó cần người vận hành.

## 2. Kiến trúc

```
                         Trình duyệt
          chưa đăng nhập  |        |  đã đăng nhập
                          v        |
              CDN (Vercel, cache)  |          file media
                          | miss   |              |
                          v        |              v
              /api/v1 (Next.js)    |     Storage + CDN của Storage
               vai trò anon        |     (upload thẳng từ trình duyệt)
                          |        |
                          v        v
                   PostgREST  ->  Postgres
                     RLS, RPC, trigger, giới hạn tốc độ ghi
                                   |
                     pg_cron: gom lượt xem   30 giây
                              tính điểm      2 phút
                              dựng feed chung 2 phút
```

Ranh giới quan trọng nhất là **câu trả lời có phụ thuộc người xem hay không**:

- Không phụ thuộc: đi qua `/api/v1` và được chia sẻ trong CDN.
- Phụ thuộc (like, theo dõi, chặn, feed cá nhân): đi thẳng tới database dưới RLS, không cache chung.

Nhờ vậy cache không thể làm lộ dữ liệu của người này cho người khác: máy chủ API không có
phiên đăng nhập và không giữ khóa service role.

### Lộ trình

| Giai đoạn | Dấu hiệu cần chuyển | Việc làm |
|---|---|---|
| 1. Hiện tại (đã xây) | | CDN cho khách, gom lượt xem, giới hạn ghi, CI |
| 2. Video | Hóa đơn băng thông tăng, hoặc video đầu phát chậm trên 4G | Transcode nền, HLS nhiều mức, CDN riêng cho media |
| 3. Database | CPU trên 60% kéo dài, hoặc hết kết nối | Nâng máy, rồi read replica cho `/api/v1` và tìm kiếm |
| 4. Feed | `get_feed` p95 trên 100 ms | Sinh sẵn ứng viên theo người dùng, `ml_score` thay công thức |
| 5. Sự kiện | Trên khoảng 1.500 lượt xem mỗi giây kéo dài | Đưa `post_view_events` ra hàng đợi, database chỉ nhận tổng |

Mỗi bước thay đúng một khối và giữ nguyên phần còn lại: bước 3 chỉ đổi địa chỉ trong
`anonRest.ts`, bước 5 chỉ đổi nơi trigger ghi vào.

## 3. Component

| Khối | Trách nhiệm | Mã |
|---|---|---|
| Route API | Khai báo đường dẫn, 4 dòng mỗi file | `src/app/api/v1/` |
| Khung API | Kiểm tra tham số, header cache, dạng lỗi | `src/data/publicApi/route.ts` |
| Các phép đọc công khai | Mỗi endpoint một khai báo: tham số, thời gian cache, RPC | `src/data/publicApi/reads.ts` |
| Gọi database từ máy chủ | Luôn là `anon`, có timeout | `src/data/publicApi/anonRest.ts` |
| Phía trình duyệt | Chọn API hay database theo trạng thái đăng nhập | `src/data/publicApi/client.ts` |
| Tham số và cursor | Dùng chung cho hai phía | `src/domain/publicQuery.ts` |

Component giao diện không biết dữ liệu đến từ đâu: chữ ký các hàm trong `data/` không đổi.

## 4. Data flow

**Khách mở trang chủ.** Trình duyệt gọi `/api/v1/feed`. CDN trả lời nếu còn hạn. Nếu không,
một function gọi `get_public_feed`, hàm này đọc một trang từ thứ tự đã dựng sẵn và không ghi gì.

**Người đã đăng nhập mở trang chủ.** Gọi thẳng `get_feed`, xếp hạng riêng và ghi `feed_seen`.

**Một lượt xem.** `record_watch` ghi vào `post_views`. Trigger thêm một dòng nhỏ vào
`post_view_events`. Mỗi 30 giây `fold_view_events` cộng dồn: một lệnh update cho mỗi bài, dù
bài đó có bao nhiêu lượt. `refresh_post_scores` đọc tổng này.

**Like, bình luận, theo dõi.** Ghi thẳng vào bảng dưới RLS. Trigger kiểm tra giới hạn tốc độ,
cập nhật bộ đếm và tạo thông báo trong cùng giao dịch.

## 5. API

Chỉ có `GET`, chỉ có dữ liệu công khai. Thành công trả `{ "data", "next" }`, lỗi trả
`{ "error": { "code", "message" } }`.

| Endpoint | Tham số | CDN giữ |
|---|---|---|
| `/api/v1/feed` | `cursor`, `limit` ≤ 30 | 60 giây |
| `/api/v1/posts/:id` | | 30 giây |
| `/api/v1/posts/:id/comments` | `cursor`, `limit` ≤ 50 | 15 giây |
| `/api/v1/posts/:id/captions` | | 60 giây |
| `/api/v1/comments/:id/replies` | `cursor`, `limit` ≤ 30 | 15 giây |
| `/api/v1/users/:id` | | 60 giây |
| `/api/v1/users/:id/posts` | `tab`, `cursor`, `limit` ≤ 48 | 60 giây |
| `/api/v1/hashtags/:tag/posts` | `cursor`, `limit` ≤ 48 | 60 giây |
| `/api/v1/trending/hashtags`, `/trending/creators` | `limit` | 5 phút |
| `/api/v1/search` | `q` (2 đến 80 ký tự) | 60 giây |
| `/api/v1/search/videos` | `q`, `cursor`, `limit` ≤ 48 | 60 giây |
| `/api/v1/handles` | `ids` (tối đa 50) hoặc `name` | 5 phút |
| `/api/v1/health` | | không cache |

- **400** `invalid_parameter`: tham số lạ hoặc sai. Không chạm database, nên `?x=1`, `?x=2`
  không thể đi vòng qua cache.
- **404** `not_found`. **503** `unavailable`: database lỗi hoặc quá 8 giây.
- **501** `not_available`: hàm trong database chưa có, tức là migration của nó chưa chạy.

`q` phải ở dạng chuẩn: chữ thường, không thừa khoảng trắng (`formatSearch` trong
`src/domain/publicQuery.ts`). "Cats" và " cats" vì thế dùng chung một bản cache.

Ghi dữ liệu vẫn đi qua PostgREST. Quá giới hạn thì nhận **429** và giao diện hoàn tác như
mọi lỗi ghi khác.

## 6. Database

### Đã thêm

| Migration | Đối tượng | Vai trò |
|---|---|---|
| 0016 | `post_view_events(id, post_id, viewers, watch_ms, completion, skips)` | Thay đổi chờ cộng dồn |
| 0016 | `post_watch_totals(post_id, viewers, watch_ms, completion, skips)` | Tổng theo bài, để tính điểm |
| 0017 | `feed_snapshots(id, post_ids[], scores[], created_at)` | Thứ tự feed chung, giữ 1 giờ |
| 0018 | Trigger `a_write_limit_trg` trên 7 bảng | Giới hạn tốc độ ghi theo tài khoản |
| 0019 | Đường giảm điểm mới, `post_scores_computed_idx` | Bài cũ vẫn xếp theo chất lượng |
| 0020 | `search_videos`, `search_users`, `profiles_handle_trgm_idx` | Tìm kiếm dùng được index |

Cả ba bảng bật RLS và không có policy: chỉ các hàm trong migration đọc ghi được.

### Điểm giảm theo tuổi bài

Điểm giảm một nửa sau mỗi 15 giờ, nhưng không xuống dưới `0,25 / (1 + tuổi / 180 ngày)`. Trước
0019 không có mức sàn: sau khoảng 10 ngày, like, thời lượng xem và sở thích của người xem đều
bị nhân với gần 0, chỉ còn tỷ lệ bỏ qua quyết định thứ tự. Bài dưới khoảng 31 giờ tuổi không
đổi điểm. Hai số 0,25 và 180 là chỗ để tinh chỉnh khi có số đo hành vi.

Mỗi lượt `refresh_post_scores` chấm lại thêm tối đa 500 bài có điểm cũ hơn 6 giờ. Như vậy đủ
cho khoảng 90.000 bài; nhiều hơn thì điểm chỉ cũ đi, không có gì hỏng.

| Hành động | Giới hạn mỗi tài khoản |
|---|---|
| Like, lưu, like bình luận | 120 mỗi phút |
| Repost, theo dõi | 60 mỗi phút |
| Bình luận | 20 mỗi phút |
| Đăng bài | 30 mỗi giờ |

### Dự kiến cho giai đoạn 2 (chưa tạo)

```sql
create table media_jobs (
    id          bigint generated always as identity primary key,
    post_id     uuid not null references posts(id) on delete cascade,
    status      text not null default 'queued',  -- queued, running, done, failed
    attempts    int  not null default 0,
    run_after   timestamptz not null default now(),
    locked_at   timestamptz,
    last_error  text
);
create table media_renditions (
    post_id     uuid not null references posts(id) on delete cascade,
    height      int  not null,
    storage_key text not null,
    bitrate     int  not null,
    primary key (post_id, height)
);
```

Worker lấy việc bằng `for update skip locked`, ghi các bản đã nén, và bài vẫn phát file gốc
cho đến khi xong. Phần này cần quyết định về nhà cung cấp và chi phí nên chưa xây.

## 7. Cache

| Lớp | Giữ gì | Hết hạn |
|---|---|---|
| Trình duyệt | Media (1 năm, key không bao giờ đổi nội dung), handle, phụ đề | Theo phiên |
| CDN | `/api/v1` | Bảng ở mục 5 |
| Database | `feed_snapshots`, `post_scores`, `post_watch_totals` | 2 phút, 2 phút, 30 giây |

- Hết hạn thì CDN vẫn trả bản cũ trong lúc lấy bản mới, nên người xem không phải chờ.
- Database lỗi thì CDN trả bản cũ thêm tối đa 1 giờ.
- Không xóa cache theo sự kiện. Thời gian ngắn là đủ và không có gì để quên. Khi cần gỡ nội
  dung ngay lập tức, bước tiếp theo là gắn cache tag theo bài.

Khách chưa đăng nhập có thể thấy: bài mới chậm tối đa khoảng 4 phút, bài đã xóa còn hiện
khoảng 1 phút (lâu hơn nếu trang ít người xem), bộ đếm chậm 30 đến 60 giây.

## 8. Kết quả đo

Postgres 18 trên máy cá nhân, một bài có 200.000 lượt xem.

| Chỉ số | Trước | Sau |
|---|---|---|
| Ghi lượt xem cùng một bài, 32 kết nối | 676 lượt/giây, 47 ms | 9.794 lượt/giây, 3,3 ms |
| Like đúng bài đó trong lúc ấy | 44 ms | 17 ms |
| Một lượt `refresh_post_scores` | 24 ms | 5 ms |
| Một trang feed cho khách, tính trong database | 8,3 ms, ghi 8 dòng | 0,2 ms, không ghi |
| 200 khách lướt 32 bài, số lần gọi database | 1.800 | 4 |

Số 1.800 ở dòng cuối là 9 lần gọi đo được ở mỗi lượt khách, nhân 200. Số 4 đo qua một cache dùng chung tự viết đặt trước app, khi handle và gợi ý tài khoản
đã có sẵn trong cache. CDN thật chia theo vùng nên số lần gọi sẽ cao hơn, nhưng vẫn không
tăng theo số khách. Gom 50.000 lượt xem mất 225 ms, dựng feed chung mất 72 ms.

Tìm kiếm trên 100.000 bài và 20.000 tài khoản, kết quả hai bản giống nhau:

| Từ khóa | Trước 0020 | Sau 0020 |
|---|---|---|
| Hiếm (200 bài) | 34,7 ms | 0,7 ms |
| Phổ biến (17.000 bài) | 20,5 ms | 7,4 ms |
| 2 ký tự | 25,1 ms | 14,2 ms |
| Từ khóa hiếm, 8 kết nối cùng lúc | 130 lượt/giây | 7.414 lượt/giây |

## 9. Triển khai

1. Chạy `npm test`, `npm run test:db`, `npm run build`. CI chạy cả ba ở mỗi PR.
2. Áp dụng các migration còn thiếu theo thứ tự số. 0016 đến 0018 đã chạy trên production ngày
   26/12/2026. 0019 và 0020 áp dụng trước hay sau khi deploy đều được: code cũ chạy được với
   database mới và ngược lại.
3. Kiểm tra `/api/v1/health` trả 200, rồi trỏ một dịch vụ giám sát vào đó. Nó báo 503 khi
   database không trả lời hoặc feed chung quá 10 phút chưa được dựng lại.

`vercel.json` đặt function ở Singapore, cùng vùng với database.

Quay lui: deploy bản trước là đủ cho phần code. Nếu cần bỏ 0018, xóa trigger
`a_write_limit_trg`. Nếu nghi bộ đếm lệch, chạy `select reconcile_counters();`.

## 10. Chưa làm

- Từ khóa 2 ký tự quá ngắn cho index trigram nên vẫn đọc cả bảng.
- Khóa anon là công khai, nên ai cố ý vẫn gọi được PostgREST trực tiếp. Chặn lưu lượng ở
  mức đó cần tường lửa trước database, không phải thay đổi trong app.
- Nâng cấp Next.js lên bản chính mới hơn (13.5.11 là bản vá cuối của nhánh 13), sinh kiểu từ database.
- Các lỗi và rủi ro còn lại: [audit-2027-01-02.md](audit-2027-01-02.md).
