# Rà soát kiến trúc

Ngày 26/12/2026. Phạm vi: toàn bộ `app/`, `libs/` và `supabase/migrations/`.
Ràng buộc: không đổi chức năng, chỉ nâng chất lượng, khả năng mở rộng và bảo trì.

Mục 1 đến 7 ghi lại thời điểm rà soát, nên dùng đường dẫn cũ (`app/utils`, `libs`). Cấu
trúc hiện tại và bảng đường dẫn cũ sang mới nằm trong [architecture.md](architecture.md).

## 1. Hệ thống hoạt động thế nào

```
Trình duyệt (Next.js App Router, gần như toàn client component)
  page / component
    -> hook            usePostEngagement, useVideoPlayerPreferences...
    -> store (zustand) stores/post.tsx (feed), stores/general.tsx (UI)
    -> utils           feed.ts, comments.ts, accounts.ts, socialInteractions.ts
         | supabase-js, khóa anon công khai
         v
Supabase
  Đọc : hàm RPC SECURITY DEFINER (get_feed, get_profile, search_*...)
  Ghi : ghi thẳng vào bảng, RLS kiểm tra auth.uid()
  Trigger : bộ đếm, thông báo, mention
  pg_cron : tính lại post_scores mỗi 2 phút
  Storage : bucket công khai `media`, mỗi video một file gốc
```

Không có tầng server riêng. Postgres chính là backend: mọi quy tắc quyền nằm ở
RLS, quyền theo cột và các hàm RPC. Vì khóa anon là công khai, một policy sai là
một lỗ hổng, kể cả khi giao diện không để lộ gì.

**Luồng feed.** `page.tsx` gọi store, store gọi `get_feed(cursor, limit, session)`.
Hàm này gom tối đa khoảng 500 ứng viên (mới, điểm cao, đang theo dõi, đúng chủ đề),
loại bài đã xem, chấm điểm, trải đều tác giả và ghi `feed_seen`. Bộ đếm và trạng
thái like/lưu/theo dõi đi kèm từng dòng, nên thẻ video không phải tải thêm.

**Luồng tương tác.** Cập nhật giao diện trước, ghi thẳng vào bảng, trigger cập nhật
bộ đếm trong cùng giao dịch. Nếu lỗi thì hoàn tác và báo toast.

Những quyết định nên giữ: bộ đếm do trigger duy trì, phân trang bằng cursor, quyền
theo cột, logic thuần tách khỏi `libs/supabase` để test được.

## 2. Vấn đề nghiêm trọng

| # | Vấn đề | Bằng chứng | Trạng thái |
|---|---|---|---|
| 1 | Ai có khóa anon cũng đọc được danh sách đã lưu của mọi người | Policy `using (true)` từ 0001. Trên DB thử, `anon` đọc được 1.922 dòng | Đã sửa, 0014 áp dụng ngày 26/12/2026. `anon` từ 161 dòng còn 0 |
| 2 | Bỏ theo dõi ở trang followers không xóa gì, dù giao diện báo thành công | `useIsFollowing` trả về chuỗi id, nơi gọi lại đọc `existing?.id` | Đã sửa |
| 3 | Bỏ like/lưu/repost bị lỗi mà không hoàn tác | supabase-js trả `{ error }` chứ không throw; 6 lệnh `delete` không kiểm tra | Đã sửa |
| 4 | Phản hồi về muộn ghi đè dữ liệu mới (đổi tab feed, mở bài/hồ sơ khác, "Load more", đăng xuất) | 4 test mới đều fail trên code cũ | Đã sửa |
| 5 | `get_feed` đọc toàn bộ lịch sử xem ở mỗi trang | Người xem 99.830 video: đọc đủ 99.830 dòng mỗi lần | Đã sửa, 0013 áp dụng ngày 26/12/2026 |
| 6 | Trình cắt ảnh nằm trong layout gốc, trang nào cũng tải | Khoảng 148 kB gzip | Đã sửa |
| 7 | Next.js 13.5.4 có cảnh báo bảo mật mức critical | `npm audit`: 11 lỗ hổng, 1 critical, 4 high | Đã sửa: Next.js 16.5.3, `npm audit` còn 0 |

## 3. Những gì đã thay đổi

**Tương tác dùng chung.** Like/lưu/repost/theo dõi trước đây viết hai lần (thẻ feed
và trang chi tiết). Giờ có ba lớp: `utils/engagement.ts` (hàm thuần),
`utils/socialInteractions.ts` (ghi, luôn kiểm tra lỗi) và `usePostEngagement`.
Mọi lệnh xóa dùng khóa tự nhiên, không phải tra id trước.

**`PostMain` từ 1.317 xuống 776 dòng.** Tách `FeedActionRail`, `FeedSeekBar`,
`FeedShareSheet`. Thanh tua tự giữ vị trí phát, nên cả thẻ không còn render lại
khoảng 4 lần mỗi giây. Thẻ được `memo`, và store được đọc theo từng trường.

**Store và phân trang.** `stores/post.tsx` đánh số từng lượt tải và bỏ kết quả cũ.
`useIsCurrent` làm việc tương tự cho followers, activity, explore và bình luận.

**Tùy chọn trình phát.** Năm bản sao gộp thành `utils/preference.ts`. Khóa
localStorage và tên sự kiện giữ nguyên, nên người dùng không mất cài đặt.

**Dọn dẹp.** Xóa 5 hook like/follow, `stores/profile.tsx` và các kiểu không dùng.

### Kết quả đo

`get_feed`, trung vị 15 lần gọi, 200.000 bài, Postgres 18 trên máy cá nhân:

| Người xem | Trước | Sau |
|---|---|---|
| Đã xem 99.830 video | 22,5 ms | 9,7 ms |
| Thích một hashtag có ở mọi bài | 41,6 ms | 12,3 ms |
| Mới | 5,4 ms | 6,0 ms |
| Theo dõi 2.999 tài khoản | 5,8 ms | 6,1 ms |
| Chưa đăng nhập | 4,0 ms | 4,1 ms |

So 233 trang (3.530 dòng) giữa hàm cũ và mới: không trang nào khác. Trên production
(258 bài, 2.842 lượt xem), 84 trang cũng giống hệt và tốc độ ngang nhau: lợi ích chỉ
xuất hiện khi dữ liệu lớn lên.

JavaScript tải lần đầu (gzip, layout + page): trang chủ 384 -> 236 kB, bài viết
379 -> 230 kB, hồ sơ 345 -> 197 kB. Cột "First Load JS" của `next build` không tính
chunk riêng của layout nên không cho thấy khác biệt này.

## 4. Rủi ro khi mở rộng, chưa xử lý

Các mục này đổi hành vi, hạ tầng hoặc cần quyết định sản phẩm.

- **Video.** Mỗi video là một file gốc, không transcode, không HLS. Giới hạn
  50 MB, kiểm tra ở cả client và kho file (migration 0021). Đây là chi phí và độ trễ lớn nhất khi có nhiều người dùng.
- **Dòng nóng.** Mỗi lượt xem hoặc like cập nhật cùng một dòng `posts`. Bài viral sẽ
  xếp hàng chờ khóa.
- **`refresh_post_scores`** gộp lại toàn bộ lượt xem của từng bài vừa có tương tác,
  mỗi 2 phút. Bài không còn tương tác giữ điểm cũ mãi, không giảm theo thời gian.
- **Tìm kiếm** dùng `%q%` rồi sắp xếp theo tương tác, nên từ khóa phổ biến vẫn đọc mọi bài khớp.
- **Giới hạn tần suất** chỉ có ở báo cáo vi phạm, và chưa có nơi xử lý báo cáo.
- **Hồ sơ** chỉ hiện 24 bài, không tải thêm được.
- **Bảo trì.** Chưa có CI, giám sát lỗi hay test end-to-end. Client Supabase không
  có kiểu, và đó là lý do lỗi số 2 lọt qua TypeScript.

**Cập nhật 26/12/2026:** dòng nóng, `refresh_post_scores`, giới hạn tần suất và CI đã xử lý ở
migration 0016 đến 0018. Điểm cũ và tìm kiếm xử lý ở 0019 và 0020. Chi tiết và số đo nằm
trong [system-design.md](system-design.md).

## 5. Thứ tự đề xuất

1. **Đã xong:** 0014 và 0013 đã áp dụng lên production ngày 26/12/2026.
2. **1-2 tuần:** CI (type check, test, build), sinh kiểu từ Supabase, nâng Next.js,
   giám sát lỗi.
3. **Trước khi mở rộng người dùng:** transcode + HLS qua CDN, giới hạn upload ở
   server, giới hạn tần suất cho like/bình luận/theo dõi, công cụ xử lý báo cáo.
4. **Khi có tải thật:** gom lượt xem theo lô, tính điểm tăng dần có giảm theo thời
   gian, chỉ mục tìm kiếm, bỏ các chỉ mục trùng khóa unique.

## 6. Phạm vi kiểm tra

Đã chạy: type check, 410 test, production build, và mở app trong trình duyệt. Các
thao tác cần đăng nhập được thử bằng phiên giả với lệnh ghi bị chặn, không ghi vào
DB thật. Hai migration được chạy thử trong giao dịch tự hủy trên production trước khi
áp dụng, rồi kiểm tra lại qua catalog và API. Chưa thử: đăng nhập bằng tài khoản thật, tải video lên, đổi ảnh đại diện
và thiết bị di động thật.

## 7. Đợt tối ưu hiệu suất

Ngày 26/12/2026. Trình duyệt: hai bản production build, Chrome 1280x800, 10 Mbps,
xóa cache trước mỗi lượt, chưa đăng nhập. Database: 200.000 bài, Postgres 18 trên
máy cá nhân.

| Chỉ số | Trước | Sau |
|---|---|---|
| JavaScript trang chủ (gzip) | 237 kB | 185 kB |
| Video đầu tiên bắt đầu phát, 10 / 3 Mbps | 1.481 / 3.788 ms | 1.301 / 3.323 ms |
| Video kế tiếp bắt đầu phát, lâu nhất trong 12 lượt lướt | 1.893 ms | 18 ms |
| Dữ liệu video khi mở trang và lướt 12 thẻ | 26,6 MB | 16,0 MB |
| Request video khi mở Explore | 27 | 1 |
| Request tra handle khi lướt 12 thẻ | 8 | 1 |
| Request kiểm tra tài khoản khi quay lại tab 5 lần | 10 | 0 |
| Số lần React cập nhật khi lướt 20 thẻ (bản dev) | 104 | 56 |
| Số lần render `PostMain`, cùng lượt đó | 113 | 78 |
| `get_posts_by_hashtag`, tag có ở mọi bài | 600 ms | 0,13 ms |
| `get_trending_creators` | 51 ms | 6,8 ms |

Đánh đổi: xem thử khi rê chuột ở Explore chậm hơn (22 -> 130 ms) vì video chỉ tải khi
cần. Dữ liệu tải ngay lúc mở trang chủ tăng (2,4 -> 5,4 MB) vì video thứ hai được nạp
trước. Không tìm thấy rò rỉ bộ nhớ khi chuyển trang: số node và listener không đổi sau
12 lần.

Hai số cuối bảng nhờ migration 0015, đã áp dụng lên production ngày 26/12/2026.

## 8. Đợt tái cấu trúc theo lớp

Ngày 26/12/2026. Không đổi hành vi, không migration, không thêm package.

| | Trước | Sau |
|---|---|---|
| File ngoài lớp dữ liệu import Supabase client | có, cả component | 0, có test chặn |
| File code lớn nhất | 1.026 dòng | 546 dòng |
| `utils/feed.ts`, chứa mọi loại truy vấn | 478 dòng | tách thành 8 module theo chủ đề |
| Phụ đề, trình phát nổi, tự cuộn | viết hai lần (feed và trang bài viết) | một hook mỗi loại |

Đối chiếu hai bản production build trong Chromium với backend giả: 28 kịch bản, hơn 200
bước, so DOM, trạng thái `<video>`, localStorage và request. Khác biệt duy nhất là dấu
thời gian và stack trace in ra console. JavaScript mỗi trang chênh từ -0,3 đến +1,8 kB gzip.

Các file còn lớn: `CommentThread` (546), `EditProfileOverlay` (505).
