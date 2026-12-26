# Kiến trúc mã nguồn

Toàn bộ mã của app nằm trong `src/`, chia theo lớp. Mỗi lớp chỉ được import các lớp
dưới nó. `src/architecture.test.ts` kiểm tra các quy tắc này mỗi lần chạy `npm test`.

```
src/
  app/        Route của Next.js: chỉ nhận params, đặt metadata, gọi một feature
  features/   Mỗi thư mục là một phần của sản phẩm: component, hook, logic màn hình
  state/      Trạng thái dùng chung: phiên đăng nhập, feed, cờ giao diện
  services/   Thao tác nhiều bước: đăng bài, xóa bài, đổi avatar, đo lượt xem
  data/       Nơi duy nhất nói chuyện với Supabase và Storage
  browser/    localStorage, <video>, toast, trích khung hình
  ui/         Component và hook dùng chung, không biết gì về sản phẩm
  domain/     Kiểu dữ liệu và quy tắc thuần, không React, không mạng
```

## Quy tắc import

| Lớp | Được import |
|---|---|
| `domain` | không lớp nào, không package nào |
| `browser`, `data` | `domain` |
| `ui` | `domain`, `browser` |
| `services` | `domain`, `browser`, `data` |
| `state` | `domain`, `browser`, `data`, `services` |
| `features` | mọi lớp trên |
| `app` | mọi lớp trên và `features` |

Thêm bốn quy tắc nữa:

- Chỉ `data` được import Supabase client.
- Chỉ `app/api` được import `data/publicApi/reads.ts`, phần chạy trên máy chủ.
- Không có vòng import, cả giữa các file lẫn giữa các feature.
- Mọi file phải thuộc một lớp.

Quan hệ giữa các feature hiện nay: `player`, `post`, `navigation` và `auth` không phụ
thuộc feature nào. `comments` dùng `post`. Các màn hình (`feed`, `post-detail`, `explore`,
`profile`, `upload`, `activity`, `settings`) dùng những phần đó và không import lẫn nhau.

## Đặt code mới ở đâu

- Câu truy vấn hoặc RPC mới: một hàm trong `data/`, trong file theo chủ đề.
- Dữ liệu công khai mà khách chưa đăng nhập cũng đọc: thêm một khai báo trong
  `data/publicApi/reads.ts` và một route trong `app/api/v1/`. Lý do và bảng endpoint nằm
  trong [system-design.md](system-design.md).
- Quy tắc tính được mà không cần mạng hay React: `domain/`, kèm test.
- Thao tác gọi từ hai hàm `data` trở lên và phải xử lý khi hỏng giữa chừng: `services/`.
- Trạng thái chỉ một màn hình dùng: hook trong feature đó. Hai màn hình không liên quan
  cùng dùng: `state/`.
- Component giao diện dùng ở hai feature trở lên: `ui/`. Danh sách, props, ví dụ và quy tắc nằm
  trong [ui-components.md](ui-components.md).
- Màn hình mới: `features/<tên>/`, và một `page.tsx` mỏng trong `app/`.
- Tên `use*` chỉ dành cho hook thật.

## Vì sao không có interface repository hay dependency injection

App có một backend, và `data/` đã là điểm thay thế duy nhất nếu đổi backend. Test thay
module này bằng `vi.mock`. Thêm một tầng interface chỉ có đúng một bản cài đặt sẽ làm
code dài hơn mà không tách rời thêm được gì. `data/storage` có interface
(`StorageAdapter`) vì phần đó đã từng phải đổi nhà cung cấp.

## Đường dẫn cũ

Comment trong `supabase/migrations/` và tài liệu trong `docs/superpowers/` dùng đường dẫn
trước ngày 26/12/2026. Các migration đã chạy nên không sửa.

| Cũ | Mới |
|---|---|
| `app/utils/feed.ts` | `data/posts.ts`, `search.ts`, `discovery.ts`, `profiles.ts`, `reports.ts`, `viewerSignals.ts` |
| `app/utils/socialInteractions.ts` | `data/interactions.ts` |
| `app/utils/handleRpc.ts`, `metadataFetch.ts` | `data/handles.ts`, `linkPreviews.ts` |
| `app/utils/*Preference.ts`, `videoPlayback.ts` | `browser/` |
| `app/utils/` (hàm thuần) | `domain/` |
| `app/types.tsx` | `domain/post.ts`, `domain/profile.ts`, còn props nằm cạnh component |
| `app/hooks/useCreatePost`, `useDeletePostById`, `useChangeUserImage` | `services/publishPost.ts`, `deletePost.ts`, `avatar.ts` |
| `app/context/user.tsx`, `app/stores/general.tsx`, `post.tsx` | `state/session.tsx`, `ui.ts`, `posts.ts` |
| `libs/supabase.ts`, `libs/storage/` | `data/supabase.ts`, `data/storage/` |
| `app/components/`, `app/layouts/` | `features/`, `ui/` |
