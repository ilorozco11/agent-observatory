# Hiệu năng Roy Agent Studio

## Kiến trúc đã chọn

Giữ Node.js HTTP cục bộ, SSE qua `EventSource`, Canvas 2D ở bản đồ và DOM/SVG cho điều khiển, số liệu. Không thêm WebSocket, Three.js, Redis hay npm dependencies. Dashboard chỉ đọc, nên chỉ cần luồng từ server về browser. Claude Code hooks cung cấp metadata quan sát được, collector chuẩn hóa rồi ghi nhật ký trên máy. Studio không chủ động chạy agent, không đẩy số liệu qua GitHub hay bản ChatGPT Site đã mở trước đó.

- Studio Live dùng `/api/events?transport=shared`: nền theo dõi **thư mục** nhật ký, gom tín hiệu đầu tiên trong cửa sổ 75 ms. Chu kỳ kiểm tra bù 4 giây nếu filesystem bỏ lỡ thông báo hoặc thư mục được thay thế. Cùng một lần đọc/dựng trạng thái cho các tab; so dấu phiên bản của file và cảnh báo để tái sử dụng phần đã dựng khi không đổi.
- Kết nối mới nhận snapshot đầy đủ; payload không thay đổi thì chỉ gửi heartbeat riêng. Heartbeat không làm phiên Claude trông như vừa hoạt động. Khi một tab đọc chậm, chờ buffer rút rồi gửi trạng thái mới nhất thay vì xếp hàng vô hạn. Công cụ cũ vẫn có API snapshot mỗi 2 giây, và demo vẫn là luồng riêng.
- Chế độ Dày/Nhẹ/Tĩnh điều khiển số hiệu ứng, không tác động KPI. Chuyển động chỉ minh họa, không biến thành sự kiện hay số agent. Giảm chuyển động của hệ điều hành được tôn trọng.

## Đo trên dữ liệu thử

`node tools/bench-studio-stream.mjs 20`: 20 ghi nhận phiên giả lập, hai kết nối HTTP loopback đồng thời ở Node 24/Linux cloud. Tính từ ngay trước khi ghi event vào journal đến khi SSE client nhận và parse snapshot chứa event. Cùng server và bộ dữ liệu, khác chính sách đẩy.

| Đường truyền | Trung vị | p95 |
|---|---:|---:|
| SSE lịch 2 giây | 1.004 ms | 1.862 ms |
| SSE Studio theo sự kiện | 78 ms | 79 ms |

Không tính thời gian Claude, thời gian nguồn cung cấp usage, render trình duyệt, hay độ trễ trên Mac/iPhone. File watch bị bỏ lỡ có thể chờ đến lượt quét bù; usage và transcript có throttle riêng. Không lấy số đo này làm SLA. Không có cam kết FPS/CPU cho máy của anh khi chưa đo bằng dữ liệu riêng trên thiết bị đó.

Thử tiếp trên Chrome/Safari máy thật với 1/5/50 phiên: đo journal→SSE, thời gian UI cập nhật, CPU/GPU và khung hình trong 30 giây khi đứng yên, lúc hoạt động, tab ẩn rồi mở lại. Chỉ cân nhắc diff theo phiên hoặc OffscreenCanvas nếu tập dữ liệu hoặc số đo xác nhận nút thắt. WebSocket có ích khi cần điều khiển hai chiều liên tục, không giải quyết vòng quét/format chậm.

Nguồn kỹ thuật: [WHATWG SSE](https://html.spec.whatwg.org/multipage/server-sent-events.html), [Node fs.watch](https://nodejs.org/api/fs.html#fswatchfilename-options-listener), [Node HTTP backpressure](https://nodejs.org/api/http.html#responsewritechunk-encoding-callback), [MDN Page Visibility](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API).
