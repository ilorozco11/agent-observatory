# Nhập dữ liệu chạy thật đã được lọc

Roy Agent Studio có thể phát lại dữ liệu anh xuất từ công cụ của mình. Trang `/studio/replay` **không** đọc tài khoản, thư mục Codex, broker sự kiện hay API ngầm. Chế độ mô phỏng và file nhập được ghi nhãn riêng.

## Chuẩn bị

Tạo JSON Lines, mỗi dòng là một sự kiện có timestamp ISO 8601 kèm múi giờ, repo và giai đoạn. Các số đếm là **gia tăng**, không phải tổng tích lũy. Công cụ chỉ nhận số nguyên không âm, bỏ tất cả trường ngoài danh sách và chuyển timestamp sang mili giây tương đối. Nó không chủ động đọc log, gửi mạng hoặc đưa prompt, khóa API hay đường dẫn máy vào bản xuất.

```json
{"timestamp":"2026-12-14T09:41:00Z","repo":"codex","stage":"scan","files":8}
{"timestamp":"2026-12-14T09:41:01.280Z","repo":"codex","stage":"plan","tokens":310}
```

Giai đoạn: `scan`, `plan`, `code`, `test`, `route`, `finish`, `error`. Trường số đếm tùy chọn: `tokens`, `lines`, `files`, `calls`, `handoffs`. Nhóm model tùy chọn: `gpt-oss-20b`, `gpt-oss-120b`, `other`. Repo là một trong 11 repo có trong dashboard. Ghi sự kiện theo thứ tự thời gian.

```sh
python3 tools/studio/import_telemetry.py < tools/studio/input.example > replay.json
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tools/studio -v
```

Trong dashboard, nhập `replay.json` để chạy thử. `tools/studio/sample-replay.json` là bản mẫu tạo sẵn; không phải dữ liệu hoạt động thật. Khi phát lại dữ liệu thật, anh tự xác minh số liệu của hệ thống nguồn; file chỉ mô tả những sự kiện đã ghi nhận.

Chế độ trực tiếp nằm ở [Roy Agent Studio](studio.md), nhận snapshot cục bộ từ Claude Code. Không dùng công cụ này để chuyển nhật ký nội bộ của collector.
