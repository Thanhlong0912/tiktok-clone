# Bộ component giao diện

Component dùng chung nằm trong `src/ui/`. Chúng không biết gì về sản phẩm: không gọi API,
không biết bài đăng hay tài khoản là gì, và chỉ được import `domain` và `browser`
(`src/architecture.test.ts` kiểm tra điều này). Phần biết về sản phẩm nằm trong `features/`.

```
Trang (features/*)            giữ dữ liệu, quyết định hiện gì
  ├─ Tabs + TabPanel          chọn danh sách
  ├─ AsyncContent             một yêu cầu, bốn trạng thái
  │    ├─ Skeleton*           đang tải
  │    ├─ StateMessage        lỗi (có "Try again") hoặc trống
  │    └─ nội dung + LoadMore đã tải, và các trang tiếp theo
  └─ ModalShell ── useDialog  hộp thoại; bàn phím và tiêu điểm
Button, TextField, Avatar, Spinner, Toast: dùng ở mọi nơi
```

## Chọn component nào

| Cần | Dùng | Props chính |
|---|---|---|
| Hiện kết quả của một yêu cầu | `AsyncContent` | `isLoading`, `skeleton`, `loadingLabel`, `error: { title, detail?, onRetry } \| null`, `isEmpty`, `empty`, `loadedLabel` |
| Thông báo trống, lỗi, cần đăng nhập | `StateMessage` | `title`, `detail`, `icon`, `action`, `tone: neutral \| error`, `size: page \| compact` |
| Khung chờ | `Skeleton`, `SkeletonRows`, `SkeletonTiles` | `count`, `hasAction`; `gridClassName` + `tileClassName` lấy đúng của lưới thật |
| Tải trang tiếp theo | `LoadMore` | `hasMore`, `isLoading`, `hasError`, `onLoadMore`, `label`, `endLabel` |
| Chuyển giữa các danh sách | `Tabs`, `TabPanel` | `id` (chung cho cả hai), `label`, `items`, `value`, `onChange`, `variant: underline \| pills`, `isStretched` |
| Hộp thoại, bảng trượt từ dưới lên | `ModalShell` | `isOpen`, `label`, `onClose`, `placement: center \| sheet`, `closeOnBackdrop` |
| Bảng có bố cục riêng | `useDialog` | `isOpen`, `onClose`, `isModal`; trả về ref gắn vào khung có `tabIndex={-1}` |
| Nút bấm | `Button` | `variant: primary \| secondary \| outline`, `size: sm \| md \| lg`, `shape: pill \| rounded`, `isLoading` |
| Link trông như nút | `buttonStyles()` | cùng `variant`, `size`, `shape` |
| Ô nhập | `TextField` | `label`, `name`, `value`, `onChange(value)`, `error`, `hint`, `isLabelHidden` |
| Ảnh đại diện | `Avatar` | `src` (URL đầy đủ), `alt`, `className` (kích thước) |
| Thông báo ngắn | `showToast(message, kind)` | trong `browser/toast`; `Toast` đã được gắn sẵn một lần |

## Quy ước khi thiết kế props

- Component được điều khiển từ ngoài: trang giữ `value`, component chỉ báo `onChange`.
- `onChange` của component dùng chung trả về giá trị, không trả về sự kiện DOM.
- Cờ đúng/sai bắt đầu bằng `is`/`has`. Khi có từ ba kiểu trở lên thì dùng `variant`,
  không thêm cờ mới.
- Những gì bắt buộc cho người dùng trình đọc màn hình là prop bắt buộc (`label`,
  `loadingLabel`), nên quên là TypeScript báo lỗi.
- Nội dung truyền bằng `children` hoặc một node (`action`, `empty`, `skeleton`), không
  truyền bằng dữ liệu của sản phẩm.

## Ví dụ

### Danh sách phân trang

```tsx
<Tabs id="follow-lists" label="Follow lists" items={TABS} value={tab} onChange={setTab} />

<TabPanel id="follow-lists" value={tab}>
  <AsyncContent
    isLoading={isLoading}
    loadingLabel="Loading followers"
    skeleton={<SkeletonRows hasAction />}
    error={hasError ? { title: "Couldn't load this list.", onRetry: reload } : null}
    isEmpty={items.length < 1}
    empty={<StateMessage icon={BsPeople} title="No followers yet" />}
  >
    <ul>{items.map((item) => <li key={item.user_id}>…</li>)}</ul>

    {/* key theo danh sách: đổi danh sách thì lịch sử phân trang bắt đầu lại */}
    <LoadMore
      key={listKey}
      hasMore={hasMore}
      isLoading={isPaging}
      hasError={pagingError}
      onLoadMore={loadMore}
    />
  </AsyncContent>
</TabPanel>
```

`isLoading` bắt đầu bằng `true`. Nếu bắt đầu bằng `false`, trang nháy chữ "chưa có gì"
trước khi yêu cầu đầu tiên chạy.

### Form

```tsx
const formRef = useRef<HTMLFormElement>(null)

const submit = async () => {
  if (!email) {
    setError({ type: 'email', message: 'An email is required' })
    focusField(formRef.current, 'email') // lỗi được đọc lên cùng ô nhập
    return
  }
  …
}

<form ref={formRef} noValidate onSubmit={(event) => { event.preventDefault(); void submit() }}>
  <TextField
    label="Email" name="email" type="email" autoComplete="email"
    value={email} onChange={setEmail}
    error={error?.type === 'email' ? error.message : ''}
  />
  <Button type="submit" isLoading={isSubmitting}>Log in</Button>
</form>
```

### Hộp thoại

```tsx
<ModalShell isOpen={isOpen} label="Edit profile" onClose={close} closeOnBackdrop={false}>
  <button data-autofocus onClick={close} aria-label="Close">…</button>
  …
</ModalShell>
```

Tiêu điểm vào phần tử có `data-autofocus`, nếu không có thì vào nút đầu tiên. Đóng lại thì
tiêu điểm về nơi đã mở. Phần tử bên trong muốn tự xử lý Escape (ví dụ bỏ trả lời bình luận
mà không đóng cả bảng) thì gọi `event.preventDefault()`.

## Bắt buộc trên mọi màn hình

**Trạng thái**

- Lỗi không bao giờ hiện như danh sách trống. "Không có video" và "không tải được" là hai
  câu khác nhau, và câu thứ hai phải có nút thử lại.
- Tải thêm bị lỗi thì giữ nguyên phần đã có và cho thử lại tại chỗ.
- Không mở form sửa trên dữ liệu chưa tải được: lưu lại sẽ ghi đè bằng ô trống.
- Đổi tab hay đổi từ khóa khi yêu cầu cũ chưa xong: câu trả lời cũ phải bị bỏ (`active`
  trong effect, hoặc `useIsCurrent`).

**Bàn phím và trình đọc màn hình**

- Chuyển trang dùng `<Link>`, hành động dùng `<button>`.
- Nhãn phải chứa chữ đang hiện: nút hiện số 5 có nhãn `Comments, 5`, không phải `Comments`.
- Nút bật/tắt giữ nguyên tên và đổi `aria-pressed`. Đừng làm cả hai cùng lúc.
- Icon trang trí có `aria-hidden="true"`. Ảnh đại diện cạnh tên để `alt` trống.
- Vùng bấm tối thiểu 24×24 px, kể cả khi hình vẽ nhỏ hơn.
- Phím Enter trong ô nhập: bỏ qua khi `event.nativeEvent.isComposing`. Bộ gõ tiếng Việt
  dùng Enter để chốt từ.
- `focus()` sau một lần chạm phải chạy ngay trong hàm xử lý, không qua `setTimeout`, nếu
  không iOS không mở bàn phím.

**Màu**

| Token | Dùng cho |
|---|---|
| `bg-accent`, `hover:bg-accent-hover` | nền tím có chữ trắng |
| `text-accent-ink`, `border-accent-ink` | chữ tím trên nền trang, sáng và tối |
| `brand` | tim, icon, thanh tiến độ; không đặt chữ lên trên |
| `spark` | vàng cho icon phụ; đậm hơn ở giao diện sáng; không đặt chữ lên trên |
| `ink`, `ink-soft`, `surface*`, `line` | phần còn lại; tự đổi theo giao diện sáng/tối |

`brand` (`#8b5cf6`) với chữ trắng chỉ đạt 4,23:1, dưới mức 4,5:1 của WCAG AA. `accent` đạt 7,1:1.
Tên app nằm ở `src/domain/brand.ts`, logo ở `src/ui/Logo.tsx` và `src/app/icon.svg`.

Độ mờ (`bg-black/45`) chỉ dùng các bước có trong `tailwind.config.ts`. Bước lạ không báo
lỗi mà bị bỏ khỏi CSS; `src/ui/opacityScale.test.ts` chặn việc này.

**Bố cục**

- Làm cho 320 px trước. Trang không được cuộn ngang; hàng tab tự cuộn trong khung của nó.
- Phần tử co giãn chứa chữ cần `min-w-0` cùng `truncate` hoặc `break-words`.
- Phần dính mép màn hình cộng thêm `env(safe-area-inset-*)`.

**Hiệu năng**

- Lưới nhiều ô: `<Link prefetch={false}>`, ảnh `lazy`, video `preload="none"` khi đã có ảnh bìa.
- Khung chờ dùng đúng lớp lưới của nội dung thật để trang không nhảy.

## Thêm một component mới

1. Đã có hai nơi dùng chưa? Nếu mới một nơi, để nó trong feature đó.
2. Có cần gọi API hoặc biết kiểu dữ liệu của sản phẩm không? Nếu có, nó thuộc `features/`.
3. Thêm test hành vi vào `src/ui/components.test.tsx`: bàn phím, tên đọc được, trạng thái.
4. Thử ở 320 px, giao diện tối, chỉ dùng bàn phím, và khi mạng lỗi.
