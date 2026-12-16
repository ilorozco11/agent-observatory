// UI copy only. Never pass journal strings, labels from imports or agent IDs
// through the dictionary. This preference holds a language code, not telemetry.
const preference = 'roy.studio.language';
const messages = {
  language: ["Ngôn ngữ", "Language"],
  local: ["Claude Code · Cục bộ", "Claude Code · Local"],
  overview: ["Tổng quan các phiên đã chọn", "Selected sessions overview"],
  localTime: ["Giờ địa phương", "Local time"],
  sources: ["Nguồn dữ liệu và chế độ", "Data source and mode"],
  sourceStatus: ["Tình trạng collector", "Collector status"],
  connecting: ["Đang kết nối", "Connecting"],
  projectFilter: ["Lọc theo dự án", "Filter by project"],
  projectInfo: ["Chỉ nhóm các phiên có cùng thư mục được ghi nhận", "Only sessions with the same recorded directory are grouped"],
  allProjects: ["Tất cả dự án", "All projects"],
  sessionFilter: ["Lọc theo phiên", "Filter by session"],
  allSessions: ["Tất cả phiên", "All sessions"],
  pause: ["Tạm dừng", "Pause"],
  reconnectInfo: ["Kết nối lại collector", "Reconnect to the collector"],
  reconnect: ["Kết nối lại", "Reconnect"],
  seeDemo: ["Xem dữ liệu mẫu", "View sample data"],
  exploreInfo: ["Xem và chọn phiên trong phạm vi đang lọc", "Browse sessions matching the current filters"],
  browse: ["Danh sách phiên ↗", "Browse sessions ↗"],
  agentEvents: ["Xem sự kiện của agent đang chọn", "Show events for the selected agent"],
  logLink: ["Nhật ký ↗", "Event log ↗"],
  pendingData: ["Đang chờ dữ liệu", "Waiting for data"],
  historyLink: ["Lịch sử & chi phí ↗", "History & cost ↗"],
  historyHint: ["Xem phiên, agent, token và chi phí trong bộ lọc hiện tại", "Review sessions, agents, tokens and cost within the current filters"],
  historyTitle: ["Lịch sử agent & chi phí", "Agent history & cost"],
  historyScope: ["Bản chụp theo bộ lọc", "Filtered snapshot"],
  historyLimits: ["Chỉ có dữ liệu gần đây. Tối đa 50 phiên từ 100 tệp (8 MiB cuối mỗi tệp), 240 sự kiện mỗi phiên hoặc agent, 120 lượt tool mỗi agent.", "Recent data only. Up to 50 sessions from 100 files (last 8 MiB each), 240 events per session or agent and 120 tool records per agent."],
  historyGuide: ["Số liệu có thể trễ kể cả khi phiên đã đóng. Chi phí không phải hóa đơn. Lọc agent không đổi tổng của phiên. Không cộng hai cấp. Dấu — là chưa rõ, không phải 0.", "Readings may lag even after a session ends. Costs are not invoices. Filtering agents does not change session totals. Never add both scopes. A dash means unknown, not zero."],
  historySearch: ["Tìm phiên, agent, model…", "Find session, agent, model…"],
  historyEnded: ["Chỉ agent đã kết thúc", "Ended agents only"],
  historySessions: ["{n} phiên", "{n} session[s]"],
  historyFirst: ["Ghi nhận đầu tiên", "First seen"],
  historyLast: ["Sự kiện cuối", "Last event"],
  historyModel: ["Model gần nhất", "Last model"],
  historyReported: ["Token ghi nhận ở cấp phiên", "Session-reported tokens"],
  historyObserved: ["Token ghi nhận theo agent", "Agent token observations"],
  historyCost: ["Ước tính của Claude", "Claude estimate"],
  historyAgentCost: ["Chi phí cấp agent", "Agent cost"],
  historyPartial: ["Thiếu dữ liệu", "Partial"],
  historyEvents: ["{n} sự kiện đã ghi nhận", "{n} recorded event[s]"],
  inspectInfo: ["Mở danh sách agent chờ bạn, lỗi và nhiệm vụ bị chặn", "Show agents waiting for input, errors and blocked tasks"],
  inspectLink: ["Cần xem ↗", "Needs attention ↗"],
  activity: ["Hoạt động", "Activity"],
  tools: ["Công cụ", "Tools"],
  recent: ["Gần đây", "Recent"],
  tasks: ["Nhiệm vụ", "Tasks"],
  session: ["Phiên", "Session"],
  trace: ["Dấu vết", "Trace"],
  agentMap: ["Bản đồ agents", "Agent map"],
  roster: ["Phiên & agent", "Sessions & agents"],
  searchHint: ["Tìm agent, phiên, dự án… /", "Agent, session, project… /"],
  searchLabel: ["Tìm agent, phiên hoặc dự án trong danh sách", "Search agents, sessions or projects"],
  focusInfo: ["Xem chi tiết agent", "Show agent details"],
  density: ["Mật độ hiệu ứng", "Effect density"],
  background: ["Mật độ hiệu ứng nền", "Background effect density"],
  dense: ["Dày", "Dense"],
  light: ["Nhẹ", "Light"],
  off: ["Tĩnh", "Static"],
  followInfo: ["Bật hoặc tắt bám theo agent gần nhất", "Toggle automatic tracking of the most recent agent"],
  follow: ["Tự theo", "Auto-follow"],
  expand: ["Mở rộng bản đồ", "Expand map"],
  collapse: ["Thu nhỏ bản đồ", "Collapse map"],
  orbits: ["Các agent trên quỹ đạo", "Agents in orbit"],
  previousAgent: ["Agent trước", "Previous agent"],
  nextAgent: ["Agent sau", "Next agent"],
  currentInfo: ["Mở chi tiết agent", "Open agent details"],
  noAgent: ["Chưa có agent", "No agents yet"],
  signals: ["Tín hiệu", "Signals"],
  window: ["5 phút · 10s", "5 min · 10 s"],
  details: ["Dữ liệu chi tiết", "Details"],
  tokens: ["Token", "Tokens"],
  handoffs: ["Điều phối", "Handoffs"],
  eventsInfo: ["Mở nhật ký các phiên trong bộ lọc", "Open the event log for filtered sessions"],
  runs: ["Lượt tool", "Tool calls"],
  allEvents: ["Mọi sự kiện", "All events"],
  outcomeInfo: ["Tối đa 24 lượt tool của agent đang chọn, mới nhất trước", "Up to 24 tool calls by the selected agent, newest first"],
  limits: ["Hạn mức", "Limits"],
  helpButton: ["ⓘ Cách đọc", "ⓘ Guide"],
  dashboard: ["Tổng quan", "Dashboard"],
  office: ["Văn phòng", "Office"],
  readOnly: ["Chỉ đọc · Không gửi dữ liệu ra ngoài", "Read only · Data stays on this device"],
  noSnapshot: ["Chưa có snapshot", "No snapshot yet"],
  close: ["Đóng", "Close"],
  running: ["Đang chạy", "Running"],
  waiting: ["Chờ bạn", "Waiting"],
  idle: ["Tạm nghỉ", "Idle"],
  completed: ["Kết thúc", "Completed"],
  unknown: ["Chưa rõ", "Unknown"],
  error: ["Lỗi", "Error"],
  success: ["Thành công", "Success"],
  cancelled: ["Đã ngắt", "Interrupted"],
  denied: ["Từ chối", "Denied"],
  pending: ["Chưa làm", "Pending"],
  in_progress: ["Đang làm", "In progress"],
  stale: ["Dữ liệu cũ", "Stale"],
  input: ["Đầu vào", "Input"],
  output: ["Đầu ra", "Output"],
  cacheRead: ["Đọc cache", "Cache read"],
  cacheWrite: ["Ghi cache", "Cache write"],
  noRecords: ["Chưa ghi nhận dữ liệu.", "No data recorded."],
  more: ["Xem thêm", "Show more"],
  recordedStatus: ["Trạng thái ghi nhận", "Recorded status"],
  parent: ["Agent cha", "Parent agent"],
  lastSeen: ["Lần cuối", "Last seen"],
  toolErrors: ["Tool / lỗi", "Calls / errors"],
  files: ["Tệp đã ghi nhận", "Recorded files"],
  toolHistory: ["Lịch sử công cụ", "Tool history"],
  outOfScope: ["Phiên ngoài phạm vi", "Session outside filter"],
  absentAgent: ["Agent không còn trên bản đồ trực tiếp", "Agent no longer live"],
  pickOther: ["Chọn agent khác trong danh sách.", "Choose another agent from the list."],
  cost: ["Chi phí", "Cost"],
  context: ["Ngữ cảnh", "Context"],
  sessionSelection: ["Các phiên đã chọn", "Selected sessions"],
  scopeInfo: ["Chọn một phiên để lọc toàn bộ Studio. Chỉ nhóm các phiên có cùng tên dự án và thư mục được ghi nhận.", "Select a session to filter Studio. Sessions are grouped only when the project name and recorded directory match."],
  emptyScope: ["Không có phiên trong phạm vi này.", "No sessions match these filters."],
  blocked: ["Chờ", "Waiting for"],
  attention: ["Cần xem", "Needs attention"],
  inspectGuide: ["Bản chụp lúc {time}, gồm cả agent không chạy. Chọn một mục để xem chi tiết.", "Snapshot at {time}, including agents that are not running. Select an item for details."],
  onOrbit: ["Trên Orbit", "On map"],
  offOrbit: ["Ngoài Orbit", "Off map"],
  noRunning: ["Không có agent nào đang chạy", "No agents running"],
  seeHistory: ["Xem các phiên trước trong Lịch sử & chi phí.", "Review previous sessions in History & cost."],
  liveLegend: ["Live chỉ hiện agent đang chạy và còn tín hiệu mới. Mở Lịch sử & chi phí để xem các agent khác. Cần xem chứa các lỗi và yêu cầu đang chờ.", "Live includes only running agents with recent activity. Open History & cost for other agents, or Needs attention for errors and pending requests."],
  liveMotion: ["Orbit hiển thị tối đa 11 agent. Chọn Đang chạy để xem toàn bộ, hoặc Ngoài Orbit để ghim một agent chưa có trên bản đồ. Viền vàng đánh dấu agent đang chọn.", "The map shows up to 11 agents. Select Running for the complete roster, or Off map to pin a peer outside the map. Gold marks your selection."],
  issues: ["Lỗi đã thấy", "Recorded issues"],
  agentsNeedingAttention: ["Agent chờ bạn hoặc báo lỗi", "Agents waiting for input or reporting errors"],
  noAttention: ["Không có agent đang chờ hoặc báo lỗi.", "No agents are waiting for input or reporting errors."],
  dependencies: ["Nhiệm vụ có phụ thuộc", "Tasks with dependencies"],
  noBlocked: ["Không có nhiệm vụ chờ phụ thuộc.", "No tasks are waiting on dependencies."],
  retained: ["{n} sự kiện còn trong lịch sử", "{n} retained event[s]"],
  issueLimit: ["Hiện {n} mục gần nhất", "Showing the latest {n} items"],
  issueInfo: ["Đây là kết quả ở thời điểm ghi nhận, không xác nhận còn lỗi hay đã xử lý.", "These are recorded outcomes, not an indication of whether an issue is still open or has been resolved."],
  backToAttention: ["Quay lại Cần xem", "Back to Needs attention"],
  noIssues: ["Không thấy lỗi, từ chối hoặc gián đoạn trong lịch sử giữ lại. Không có dữ liệu không có nghĩa mọi lượt đều tốt.", "No errors, denials or interruptions in retained history. Missing data does not imply every call succeeded."],
  evidence: ["Bằng chứng", "Evidence"],
  recordedAt: ["Ghi nhận lúc", "Recorded at"],
  eventStatus: ["Trạng thái lúc xảy ra", "Status at the time"],
  recordedDetails: ["Chi tiết đã ghi nhận", "Recorded details"],
  agentContext: ["Nhật ký quanh sự kiện · Cùng agent", "Nearby events · Same agent"],
  sessionContext: ["Nhật ký quanh sự kiện · Phiên", "Nearby events · Session"],
  noContext: ["Không còn bối cảnh trong bản chụp đã mở.", "No surrounding events remain in this snapshot."],
  backToIssues: ["Quay lại Lỗi đã thấy", "Back to recorded issues"],
  log: ["Nhật ký", "Event log"],
  sessions: ["Phiên", "Sessions"],
  agents: ["Agent", "Agents"],
  active: ["Chạy", "Running"],
  calls: ["Tool", "Tool calls"],
  countAgents: ["{n} agent", "{n} agent[s]"],
  countTools: ["{n} lượt tool", "{n} tool call[s]"],
  countSessions: ["Xem {n} phiên ↗", "View {n} session[s] ↗"],
  countRecent: ["{n} lượt gần nhất", "{n} recent call[s]"],
  countChart: ["{n} sự kiện còn trong lịch sử của 5 phút gần nhất. Mỗi khoảng rộng 10 giây.", "{n} retained event[s] in the last 5 minutes. Each interval spans 10 seconds."],
  chartTitle: ["Tín hiệu gần nhất của agent đã chọn · Số liệu theo bộ lọc", "Selected agent’s most recent signal · Counts reflect the current filters"],
  toolStarts: ["Gọi tool", "Tool starts"],
  modelStarts: ["Gọi model", "Model calls"],
  agentStarts: ["Mở agent", "Agent starts"],
  toolFailures: ["Lỗi / từ chối", "Errors / denials"],
  noResults: ["Không có kết quả.", "No results."],
  noAgents: ["Chưa có agent.", "No agents yet."],
  startedAt: ["Bắt đầu", "Started"],
  endedAt: ["Kết thúc", "Ended"],
  duration: ["Thời lượng", "Duration"],
  returned: ["Công cụ đã trả kết quả thành công. Không phải xác nhận bài test đậu.", "The tool returned successfully. This does not confirm that tests passed."],
  unconfirmed: ["Chưa có kết quả được xác nhận cho lượt này.", "No confirmed outcome for this call."],
  asRecorded: ["Theo kết quả công cụ được ghi nhận.", "Based on the recorded tool outcome."],
  matching: ["Sự kiện khớp mã lượt tool", "Events matching the tool call ID"],
  notMatched: ["Không còn hoặc chưa có sự kiện mang đúng mã lượt này.", "No retained events match this call ID."],
  noTools: ["Chưa ghi nhận tool", "No calls recorded"],
  unselected: ["Chưa chọn agent", "No agent selected"],
  filteredSessions: ["Các phiên trong bộ lọc", "Filtered sessions"],
  asOf: ["Tại", "As of"],
  sessionUnset: ["Chưa chọn phiên", "No session selected"],
  detail: ["Chi tiết", "Details for"],
  noEvent: ["Chưa có sự kiện", "No events yet"],
  modelTicks: ["Lượt gọi model của agent trong 5 phút · 10 giây mỗi cột", "Model calls by this agent over 5 minutes · 10 seconds per bar"],
  activityTicks: ["Sự kiện bắt đầu, thành công, lỗi hoặc bị từ chối của công cụ trong 5 phút", "Tool starts, successes, errors and denials over 5 minutes"],
  noLinks: ["Chưa ghi nhận quan hệ cha – con.", "No parent–child links recorded."],
  noCalls: ["Chưa ghi nhận lần gọi công cụ nào.", "No tool calls recorded."],
  noTasks: ["Phiên chưa có nhiệm vụ được ghi nhận.", "No tasks recorded for this session."],
  noTrace: ["Agent chưa gọi công cụ.", "This agent has not called any tools."],
  status: ["Trạng thái", "Status"],
  activeRequests: ["Yêu cầu mở", "Open requests"],
  noTokens: ["Chưa có dữ liệu token.", "No token data yet."],
  project: ["Dự án", "Project"],
  noSessions: ["Chưa có dữ liệu phiên.", "No session data yet."],
  filteredProject: ["Dự án ngoài phạm vi", "Project outside filter"],
  pin: ["Đã ghim", "Pinned"],
  missingProject: ["Dự án không còn trong snapshot", "Project no longer in the snapshot"],
  missingSession: ["Phiên không còn trong snapshot", "Session no longer in the snapshot"],
  emptySession: ["Chưa có agent cho phiên này", "No agents in this session yet"],
  emptyStudio: ["Đang chờ Claude Code", "Waiting for Claude Code"],
  resetFilters: ["Chọn Tất cả dự án và Tất cả phiên để hiện lại dữ liệu.", "Select All projects and All sessions to show the data again."],
  connectHelp: ["Nạp plugin với claude --plugin-dir ./plugin rồi yêu cầu Claude đọc README. Agent sẽ tự xuất hiện tại đây.", "Load the plugin with claude --plugin-dir ./plugin, then ask Claude to read the README. Agents will appear here automatically."],
  overflow: ["đang chạy ngoài bản đồ", "running off the map"],
  onMap: ["{n} agent trên bản đồ", "{n} agent[s] on the map"],
  visuals: ["Vệt sáng nền là hiệu ứng", "Background trails are decorative"],
  updated: ["Cập nhật", "Updated"],
  offline: ["Mất kết nối", "Disconnected"],
  sample: ["Dữ liệu mẫu", "Sample data"],
  paused: ["Đang dừng", "Paused"],
  live: ["Trực tiếp", "Live"],
  goLive: ["Về trực tiếp", "Back to live"],
  sampleInfo: ["Dữ liệu minh họa, không phải phiên Claude Code thật.", "Sample data, not real Claude Code sessions."],
  demoInfo: ["Server đang chạy --demo. Để xem trực tiếp, dừng demo và chạy npm start.", "The server is running with --demo. To go live, stop the demo and run npm start."],
  hold: ["Đang xem bản chụp đã tạm dừng.", "Paused snapshot, not current activity."],
  disconnected: ["Collector đã ngắt kết nối.", "The collector disconnected."],
  staleInfo: ["Chưa có tín hiệu mới để xác nhận agent đang chạy.", "No recent activity to confirm a running agent."],
  badSnapshot: ["Không đọc được snapshot.", "Could not read the snapshot."],
  retaining: ["Bản chụp cuối vẫn ở mục Lịch sử.", "The last snapshot remains in History."],
  retrying: ["Đang thử lại.", "Retrying."],
  collectorRead: ["Collector chưa đọc được dữ liệu.", "The collector could not read the data."],
  collectorLost: ["Mất kết nối với collector.", "Lost connection to the collector."],
  timeout: ["Chưa nhận được snapshot mới.", "No new snapshot received."],
  resume: ["Tiếp tục", "Resume"],
  source: ["Nguồn Claude Code", "Claude Code source"],
  localInfo: ["Dữ liệu lấy từ plugin trên cùng máy. Không cần nhập JSON.", "Data comes from the plugin on this device. No JSON import is needed."],
  collector: ["Collector → nhật ký cục bộ →", "Collector → local journal →"],
  onChange: ["Theo thay đổi nhật ký.", "On journal changes."],
  everyTwo: ["Mỗi 2 giây.", "Every 2 seconds."],
  select: ["Chọn", "Select"],
  guide: ["Cách đọc Studio", "Studio guide"],
  intro: ["Mỗi nhãn quỹ đạo là một agent trong phiên. Chọn tên để ghim, nhấn tên dưới bản đồ để xem chi tiết. “Tự theo” bám theo sự kiện agent mới nhất.", "Each orbit label represents an agent. Select a name to pin it. Select the name below the map for details. Auto-follow tracks the most recent agent event."],
  filters: ["Số liệu trên đầu trang, công cụ và biểu đồ theo bộ lọc dự án và phiên; các bảng còn lại theo agent đã chọn hoặc phiên của agent đó. Ô tìm kiếm chỉ thu gọn danh sách.", "Project and session filters apply to the top counters, tools and charts. The other panels describe the selected agent or its session. Search narrows the list only."],
  legend: ["▶ đang chạy · Ⅱ chờ bạn · ! lỗi · ◷ dữ liệu cũ · ○ nghỉ · □ kết thúc · ? chưa rõ. Quỹ đạo xanh ngọc là agent đang chạy, quỹ đạo mờ là agent đã kết thúc. Viền vàng đánh dấu agent đang chọn.", "▶ running · Ⅱ waiting · ! error · ◷ stale · ○ idle · □ completed · ? unknown. Mint orbits mark running agents. Dim orbits mark agents that have stopped. A gold outline marks the selected agent."],
  motion: ["Một chấm sáng chạy từ cha sang con khi mở agent, ngược lại khi agent kết thúc. Kết thúc không đồng nghĩa thành công. Các vòng lóe theo sự kiện mới; vệt sáng nền chỉ là hiệu ứng. Chọn Tĩnh để dừng chuyển động.", "A dot travels from parent to child on launch and returns when the child stops. Stopping does not imply success. Rings flash on new events. Background trails are decorative. Select Static to stop motion."],
  callGuide: ["Từ mỗi agent trên bản đồ, vệt cam đi tới Gọi tool, vệt tím tới Gọi model. Chiều ngược lại báo lượt gọi kết thúc, không có nghĩa là thành công. Khi nhiều lượt cùng lúc, các vệt được gộp. Mở biểu đồ để xem riêng sự kiện bắt đầu và kết thúc.", "Amber paths connect each agent to Tool starts, violet paths to Model calls. Inbound pulses indicate a recorded end, not necessarily success. Bursts are grouped. Open either chart to inspect starts and ends separately."],
  callEnds: ["Sự kiện kết thúc trong 5 phút qua · Không cộng vào biểu đồ", "End events in the last 5 minutes · Not counted in the chart"],
  chartGuide: ["Biểu đồ đếm sự kiện còn trong snapshot, không phải số đo mỗi giây. “—” là chưa có thông tin. Chi phí do Claude ước tính, không cộng token của phiên và agent.", "Charts count events retained in the snapshot, not rates per second. “—” means unavailable. Claude estimates costs. Session and agent tokens are not added together."],
  gridGuide: ["Lượt tool: tối đa 24 công cụ của agent đang chọn, mới nhất trước. ▶ chạy · ✓ trả kết quả · ! lỗi · × từ chối · ■ gián đoạn · ? chưa rõ. Dùng phím mũi tên để đi giữa các ô và Enter để đọc chi tiết. Mở tiêu đề để xem mọi sự kiện trong bộ lọc. “Lỗi đã thấy” không xác nhận lỗi vẫn còn.", "The Tool calls panel shows up to 24 calls by the selected agent, newest first. ▶ running · ✓ returned · ! error · × denied · ■ interrupted · ? unknown. Use the arrow keys to move and Enter for details. Select the heading for all filtered events. Recorded issues may have been resolved."],
  signalGuide: ["Đường sáng nối tới biểu đồ có tín hiệu gần nhất của agent đang chọn trong 5 phút. Cột ở Model đếm lượt gọi model của agent; ở Sự kiện đếm các sự kiện bắt đầu, thành công, lỗi và từ chối công cụ của bộ lọc. Mỗi cột là 10 giây, không phải âm thanh.", "The bright line points to the chart with the selected agent’s latest signal in the last 5 minutes. Model bars count that agent’s requests. Bars in Tool calls count filtered tool starts, successes, errors and denials. Each bar spans 10 seconds. These are not audio levels."],
  shortcuts: ["/ tìm kiếm · Esc thoát bản đồ. Hộp chi tiết giữ số liệu tại thời điểm mở. Dữ liệu mẫu là các phiên minh họa riêng, không dùng nhật ký thật.", "/ to search · Esc to exit the expanded map. Details show a snapshot from the moment you opened them. Sample sessions are separate from the live journal."],
  invalid: ["Một số bản ghi đang ghi dở hoặc không hợp lệ đã được bỏ qua.", "Some incomplete or invalid records were skipped."],
  truncated: ["Lịch sử phiên dài đã được giới hạn; số liệu phiên đó có thể chỉ gồm phần gần nhất.", "Long session histories were trimmed. Their totals may reflect only recent activity."],
  recentSessions: ["Đang hiển thị {n} phiên có dữ liệu mới nhất.", "Showing the {n} most recent session[s]."],
  skipped: ["Đã bỏ qua {n} sự kiện không hợp lệ hoặc chưa được hỗ trợ.", "Skipped {n} invalid or unsupported event[s]."],
};

export function createLanguage(host = window, extra = {}) {
  const catalog = {...messages, ...extra};
  let lang = 'vi';
  try { if (host.localStorage.getItem(preference) === 'en') lang = 'en'; }
  catch { /* Storage may be disabled. The in-memory switch still works. */ }
  let numbers = new Intl.NumberFormat(locale());
  function locale() { return lang === 'en' ? 'en-US' : 'vi-VN'; }
  function t(key) {
    if (!Object.hasOwn(catalog,key)) throw new RangeError('Unknown Studio message: ' + key);
    return catalog[key][lang === 'en' ? 1 : 0];
  }
  function format(n) { return Number.isFinite(n) ? numbers.format(n) : '—'; }
  function count(key,n) { return t(key).replace('{n}',format(n)).replace('[s]',n === 1 ? '' : 's'); }

  // Translate only known collector notices. Third-party messages stay verbatim.
  function warning(message) {
    if (message === messages.invalid[0]) return t('invalid');
    if (message === messages.truncated[0]) return t('truncated');
    const recent = /^Đang hiển thị (\d+) phiên có dữ liệu mới nhất\.$/.exec(message)
      ?? /^Showing the (\d+) most recently active sessions\.$/.exec(message);
    if (recent) return count('recentSessions',Number(recent[1]));
    const skipped = /^(\d+) invalid or unsupported event\(s\) skipped\.$/.exec(message);
    return skipped ? count('skipped',Number(skipped[1])) : message;
  }
  // Only annotated, app-owned leaf nodes are translated. In particular,
  // the user's filter text and dynamically constructed rows are never scanned.
  function bind(doc, onChange) {
    const picker = doc.getElementById('language');
    const labels = [...doc.querySelectorAll('[data-i18n], [data-aria], [data-hint], [data-placeholder]')];
    function apply() {
      picker.value = lang;
      doc.documentElement.lang = lang;
      for (const node of labels) {
        const {i18n,aria,hint,placeholder} = node.dataset;
        if (i18n) node.textContent = t(i18n);
        if (aria) node.setAttribute('aria-label',t(aria));
        if (hint) node.title = t(hint);
        if (placeholder) node.placeholder = t(placeholder);
      }
    }
    apply();
    picker.onchange = () => {
      const next = picker.value === 'en' ? 'en' : 'vi';
      if (next === lang) return;
      lang = next;
      numbers = new Intl.NumberFormat(locale());
      try { host.localStorage.setItem(preference,lang); }
      catch { /* Keep the choice for this page only. */ }
      apply();
      onChange();
    };
  }
  return { t, count, format, locale, warning, bind };
}
