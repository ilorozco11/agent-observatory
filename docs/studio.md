# Roy Agent Studio · Claude Code local

## Khởi động

Cần Node.js 22+ và Claude Code có [Mods](https://code.claude.com/docs/en/plugins/mods/overview). Dự án khuyến nghị Claude Code 2.1.299+ cho phần giao diện mod; nếu bản cài thiếu khai báo kiểu cho API, cập nhật CLI và kiểm tra lại theo [tài liệu giao diện](https://code.claude.com/docs/en/plugins/mods/interface). Không cần npm install, database hay dịch vụ trung gian. Trong checkout đã cập nhật, chạy:

```sh
node --version
claude --version
claude plugin validate ./plugin
claude --plugin-dir ./plugin
```

Trong terminal Claude Code, gõ `/plugin`. Kiểm tra dòng **mod active** bên dưới các thẻ có tên `agent-observatory`. Lệnh `validate` chỉ kiểm tra cấu trúc, không chứng minh mod đã chạy. Sau đó dùng `/agents-studio` rồi mở liên kết của lệnh trong trình duyệt trên **cùng máy**. Có thể thay `./plugin` bằng đường dẫn tuyệt đối khi chạy Claude từ dự án khác. Nếu plugin đã cài qua marketplace, cập nhật và mở lại phiên đó, không nạp thêm bằng `--plugin-dir`. Lệnh mở pane `/agents-board`, dashboard `/agents-web` và văn phòng `/agents-office` vẫn tương thích.

Muốn quản lý server thủ công: chạy `npm start` trong terminal riêng trước khi dùng các lệnh trên. Khi nâng cấp, dừng bản cũ (Ctrl+C nếu chạy foreground), cập nhật checkout bằng `git pull --ff-only` khi đang ở đúng nhánh, sau đó mở lại Claude Code và server. Nếu server nền cũ vẫn chiếm cổng, chọn một cổng trống cho cả hai terminal, ví dụ `export AGENT_OBSERVATORY_PORT=47832`. Không xóa dữ liệu cũ.

## Địa chỉ trên máy

| Địa chỉ mặc định | Nguồn |
|---|---|
| [Studio](http://127.0.0.1:47831/studio) | Snapshot Claude Code schema v1, tự cập nhật qua SSE cục bộ. Không cần chọn tệp. |
| [Xem mẫu](http://127.0.0.1:47831/studio?demo=1) | Các agent giả lập có nhãn. Với `npm run demo`, toàn bộ server chạy giả lập cho tới khi dừng và chạy lại bằng `npm start`. |

## Đọc màn hình desktop

- **Studio trực tiếp:** lọc dự án → phiên → agent. Chỉ nhóm khi tên dự án và thư mục làm việc trùng chính xác; nếu thiếu thư mục, bị rút gọn hoặc đã che tên, các phiên vẫn tách riêng. Bấm **Xem … phiên** để xem từng phiên, dải hoạt động để mở nhật ký agent, hoặc **Cần xem** để tìm agent chờ, lỗi và nhiệm vụ có phụ thuộc. Đường sáng nối đến tín hiệu gần nhất của agent đã chọn nếu có trong cửa sổ 5 phút. Các biểu đồ vẫn tổng hợp theo phạm vi lọc.
- **Nhiệm vụ:** phần “Cần xem” bỏ qua các phụ thuộc đã hoàn thành trong cùng phiên. “Chưa rõ” là mã tự tham chiếu, đã xóa hoặc không có trong dữ liệu. Mở bảng để đọc tên các việc còn chờ.
- **Lượt tool:** 24 lượt gần nhất còn trong lịch sử agent đang chọn, mới nhất trước. Dùng mũi tên để chuyển ô, Enter để mở giờ địa phương, kết quả và sự kiện có cùng mã lượt. Bấm tiêu đề **Mọi sự kiện** để xem nhật ký các phiên đang lọc. ✓ là công cụ trả kết quả thành công, không có nghĩa bài test đậu. Không có kết quả là dấu hỏi, không tự điền các ô trống. Hook mới có thể đánh dấu đúng ô, kèm một vệt ngắn từ nhãn agent nếu cả hai còn trên màn hình; không phát lại khi nạp, nối lại hay bỏ tạm dừng.
- **Lỗi đã thấy** trong **Cần xem:** giữ lỗi, từ chối và gián đoạn còn trong lịch sử phiên hoặc agent, kể cả khi agent đã chạy tiếp. Hiện tối đa 100 mục gần nhất; nhấn một mục để xem ngữ cảnh quanh sự kiện. Đây là lịch sử, không xác nhận lỗi đang xảy ra hay đã được xử lý.
- **Agent đang chọn:** trên khung bên trái, thẻ vàng cho biết tên agent, phiên và công cụ gần nhất nếu có. Bấm thẻ hoặc tên dưới quỹ đạo để xem chi tiết. Khi chiều cao không đủ và có nhiều agent, Studio dành chỗ cho danh sách thay vì lặp lại thẻ.
- **Điều phối:** chỉ hiển thị quan hệ cha → con được ghi nhận. Sơ đồ hiển thị tối đa năm nhánh; mở tiêu đề để chọn bất kỳ agent con nào trong đúng phiên.
- **Kiểm tra một màn hình:** ở 1280×720, 1366×768, 1440×900 hoặc 1920×1080, mở Studio với thu phóng 100%. Kiểm tra đủ tám bảng, danh sách, bản đồ, sáu biểu đồ và điều khiển mà không cuộn trang. Danh sách dài cuộn bên trong khung. Không có sự kiện thì hiển thị trạng thái chờ, không phát dữ liệu minh họa thay thế.

## Số liệu và hiệu ứng

- **Giờ địa phương** dùng múi giờ của trình duyệt cho đồng hồ, nhật ký và chi tiết. Mốc dữ liệu gốc, thứ tự sự kiện và thời lượng phát lại không thay đổi.
- Nếu nhấn Esc hoặc từ chối cấp quyền làm lượt bị ngắt, Studio ghi nhận [`Interrupt`](https://code.claude.com/docs/en/hooks#interrupt) khi Claude Code gửi tín hiệu này. Công cụ chưa có kết quả được đánh dấu chưa rõ, không mặc định là thành công.
- Đầu trang đếm phiên, agent, agent chạy/chờ và tool theo bộ lọc phiên. Chọn một agent trong danh sách hoặc trên quỹ đạo để ghim. Bấm tên dưới bản đồ để xem model, quan hệ, tệp, token và lịch sử tool. Nhấn “Đã ghim” để theo lại agent cập nhật gần nhất. Ô tìm kiếm chỉ lọc danh sách.
- **Quỹ đạo:** mỗi agent đang chạy có đường sáng xanh ngọc và quầng sáng riêng, kể cả khi bạn chọn agent khác. Viền vàng chỉ agent được chọn. Quỹ đạo của agent đã kết thúc mờ đi, không còn vệt chuyển động riêng. Nếu kết thúc do lỗi, nhãn vẫn có dấu ! màu đỏ. Chờ, lỗi tool, tạm nghỉ và dữ liệu cũ không tự động tính là kết thúc.
- Quỹ đạo có tối đa 11 vị trí mang nhãn. Khi đông, Studio giữ agent được chọn và ưu tiên các agent đang chạy có dữ liệu mới. Nếu vẫn còn agent đang chạy ngoài bản đồ, chân trang ghi số lượng và danh sách vẫn đánh dấu từng agent. Agent ngoài bản đồ vẫn chọn được; agent được ghim luôn có vị trí. Ở màn hình nhỏ, một số nhãn ẩn để tránh chồng chữ. Số hạt sáng và chuyển động quỹ đạo chỉ để minh họa; vòng lóe chỉ được kích hoạt bởi sự kiện mới trong 6 giây gần nhất. Trạng thái của từng agent vẫn đọc được ở chế độ Tĩnh: ▶ đang chạy, Ⅱ chờ bạn, ! lỗi, ◷ dữ liệu cũ, ○ tạm nghỉ, □ kết thúc, ? chưa rõ. Dày/Nhẹ/Tĩnh không thay đổi dữ liệu. Tôn trọng tùy chọn giảm chuyển động của hệ điều hành.
- Khi nhận sự kiện mới trong sáu giây gần nhất, dải nhật ký và khung liên quan sáng lên theo agent đang chọn. Vòng ở **Sự kiện** phản hồi hoạt động công cụ trong bộ lọc. Khi ghi nhận mở hoặc kết thúc agent con có cha xác định trong cùng phiên, hạt sáng đi từ cha sang con hoặc ngược lại trong **Điều phối**, và trên bản đồ nếu cả hai cùng hiện diện. Hạt trở về không chứng minh công việc thành công. Không phát lại các hiệu ứng khi nạp lần đầu, trở về từ tab ẩn, nối lại hay tiếp tục sau khi tích lũy dữ liệu lúc tạm dừng. Các cột là số đếm thực tế, không phải âm thanh.
- Công cụ và danh sách sự kiện quanh bản đồ lấy từ các phiên đã chọn. Các bảng khác theo agent hoặc phiên của agent đó. Context, chi phí ước tính và hạn mức thuộc **phiên**; token agent hiển thị riêng. Không cộng đúp. Chưa có số liệu là `—`.
- Sáu biểu đồ đếm sự kiện còn trong lịch sử, chia 30 khoảng × 10 giây. Snapshot giới hạn 240 sự kiện/phiên và 120 tool/agent, nên lịch sử gần đây có thể ít hơn tổng đã ghi nhận. Chọn một biểu đồ hoặc tiêu đề bảng để đọc chi tiết tại thời điểm mở.
- Mất kết nối giữ trạng thái cuối, không tự chạy demo. “Dữ liệu cũ” nghĩa là chưa có hoạt động trong khoảng collector quy định (mặc định 90 giây), không đồng nghĩa lỗi. Heartbeat chỉ xác nhận đường truyền. Xem [thiết kế và phép đo](studio-performance.md).

## Xác nhận và xử lý sự cố

1. Mở `/api/health` trên cùng host/cổng. Cần thấy `version: 0.3.0`, `mode: live`. Nếu là demo, dừng server mẫu trước.
2. Trong Claude Code có plugin, yêu cầu đọc README. Kiểm tra tên dự án, agent và sự kiện Read. Nếu chưa thấy, đối chiếu cổng, `AGENT_OBSERVATORY_HOME` và máy/VM thực sự chạy Claude. Server độc lập không thể tự phát hiện phiên chưa nạp plugin.
3. Chọn Dày rồi Nhẹ hoặc Tĩnh. Kiểm tra số agent không đổi khi không có sự kiện. Dừng màn hình, tạo hoạt động khác, tiếp tục để xem bản mới nhất.
4. Chỉ URL localhost trên máy cài plugin mới đọc dữ liệu thật. Không mở host công khai, chuyển tiếp cổng hoặc đăng nhật ký lên GitHub để kết nối một Site bên ngoài.

Studio không điều khiển agent và không truy cập transcript trực tiếp. Dùng chuẩn riêng tư của collector hiện tại, xem [README](../README.md). Chế độ trực tiếp không lưu metadata vào localStorage. Inter, DM Mono và Space Grotesk được phục vụ từ thư mục [assets](../plugin/web/studio/assets) với giấy phép OFL đi kèm.

**Đã kiểm tra:** Claude Code 2.1.347 trên Linux x64, chạy `claude plugin validate ./plugin` và khởi tạo bằng `--init-only` trong môi trường tách biệt, không đăng nhập. Nhật ký có sự kiện mở và kết thúc phiên. Chưa kiểm thử pane trong phiên đăng nhập thật hay Claude Code chạy trực tiếp trên Windows. Đường dẫn Windows có khoảng trắng mới được thử với host mô phỏng.

Kiểm tra bằng `npm run check`, `npm run privacy-check`, `npm test`. Các kiểm thử Node dùng collector và HTTP loopback, DOM/Canvas và host Claude giả lập, không thay thế kiểm tra hiển thị trên trình duyệt hoặc cài plugin thật.
