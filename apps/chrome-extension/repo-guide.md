# 這個倉庫是什麼

這是使用者自行掌控的思考資料倉庫，由 After-thinking Capture 保存 AI 對話原文與標記，供後續 AI 交接、開發、研究及寫作重複利用；六階段分析是選用的深度加工流程。

This user-controlled repository stores captured conversations and annotations as reusable thinking assets for AI handoff, development, research and writing. The six-stage analysis is optional.
整理方法來自 After-thinking：https://github.com/DaichiaYu/After-thinking

> 這個檔案由擴充功能自動產生，擴充功能更新時會一起更新。想自己寫指引的話，刪掉第一行的標記，之後就不會再被覆蓋。

## 資料夾

```
AGENTS.md                      這份地圖
guides/
  outline-ai.md                請 AI 先標一版時，outline.ai.json 的寫法（擴充功能自動產生）
  digest-ai.md                 選用的 AI 檢索摘要格式和來源約束
inbox/
  index.jsonl                  擷取歷程（每次新增實質擷取版本一行）
  conversation-catalog.json    程式產生的全域對話索引（搜尋入口）
  conversation-catalog.md      同一索引的閱讀版
  labels.json                  使用者的整理狀態：未處理／已整理／不用整理、自訂標籤、備註（有設定才會有）
  2026-10/                     依「對話開始的月份」分的資料夾
    gemini-<對話編號>/
      source/
        conversation.jsonl     對話原文，一行一則訊息
        metadata.yaml          擷取資訊（平台、網址、時間、擷取方式、警告）
        snapshot.json          新版擷取的版本／比較與訊息身分紀錄（舊版可能沒有）
        attachments/           對話裡的圖片和檔案原檔（有抓到才會有）
      outline.json             使用者自己做的標記：主題分組或關鍵（有標才會有）
      outline.ai.json          AI 先標的建議，給使用者審閱用（有請 AI 標才會有）
      digest.ai.json           選用的 AI 檢索摘要（未審核）
  undated/                     找不到原始時間的對話
  gemini-<對話編號>/           較早版本擷取的對話（還沒依月份分）
{{ROOT}}<討論編號>/            已經挑出來、要用 After-thinking 分析的討論
  source/                      同上
  outline.json                 同上（有標才會有）
  outline.ai.json              同上（有請 AI 標才會有）
  digest.ai.json               選用的 AI 檢索摘要（未審核）
  state.yaml                   分析進度
  corrections.yaml             使用者的修正
  analysis/                    分析結果
articles/                      可選的下游寫作工作區（若使用 display-AT；trace.yaml 追溯來源）
```

- `inbox/` 是還沒整理的原始擷取；`{{ROOT}}` 是挑出來正式分析的。同一段對話可能兩邊都有。
- 上述是可能的路徑，不是實際庫存；若有程式產生的全域索引，先查看它的生成時間與原始資料路徑。若缺少索引，也要檢查討論資料夾，不可把擷取紀錄當作全部資料。articles/ 可能在另一個倉庫；AT 不負責追蹤所有下游寫作位置。
- README.md 可能屬於使用者或其他工具；本擴充功能不覆寫它。若維護入口，只連向本指引和可用索引即可。
- 舊版擷取的對話直接放在 `inbox/gemini-<編號>/`，沒有月份資料夾；以 `index.jsonl` 的 `folder` 欄位為準。

## v0.8.0 功能整合與檔案分工

Grok／四平台附件原檔、問題預覽、使用者標記、AI 建議審查、對話清單與標籤都已整合進同一版本。此倉庫存放擷取結果及分析前標記，不表示已完成 AT 六階段分析。

先透過 `inbox/conversation-catalog.json` 或 `.md` 找對話資料夾（有的話），再用 `inbox/index.jsonl` 核對擷取歷程，查 `inbox/labels.json`（若有）瞭解使用者是否選擇不用整理。有 `outline.json` 時，它才是分析階段採用的使用者標記骨架；`outline.ai.json` 僅供標記頁審查，不能直接視為使用者判斷。附件原檔位於 `source/attachments/`，標記為 `missing` 的原檔在擷取時未能取得。

## v0.8.1：精簡 AI 草稿指令

使用者從標記頁按「複製指令」時，指令只包含此次對話的 GitHub 倉庫／分支／資料夾、原文路徑、訊息數與 `source_fingerprint`。如果 AI 能讀寫這個倉庫，應先讀這裡的 `guides/outline-ai.md`（由擴充功能建立的完整規則與 JSON 格式），再讀對話原文；**只寫回該段對話的 `outline.ai.json`**，不可改動 `outline.json` 或 `source/`。使用者若走下載檔案方式，完整規則會直接包在下載的 Markdown 裡。AI 草稿仍需經使用者在標記頁審查，不能直接視為分析輸入。

## inbox/index.jsonl（擷取紀錄）

每行一個 JSON：

| 欄位 | 意思 |
|---|---|
| `platform` | `gemini`、`chatgpt`、`claude` 或 `grok` |
| `conversation_id` | 平台上的對話編號（網址裡那段） |
| `title` | 對話標題 |
| `url` | 原始對話網址 |
| `folder` | 存放位置（相對於倉庫根目錄） |
| `mode` | `batch`（批量）或 `manual_click`（單段） |
| `started_at` / `updated_at` | 對話開始／最後一則的原始時間（UTC，找不到是 null） |
| `captured_at` | 擷取的時間 |
| `messages` / `author_messages` / `chars` | 訊息數、使用者訊息數、總字數 |
| `attachments` / `attachments_saved` / `attachments_missing` | 附件數、有存原檔的、沒拿到原檔的 |
| `warnings` | 擷取時的警告，例如 `timed_out`、`possible_gaps`、`truncated_messages` |
| `outline_updated_at` / `outline_mode` | 使用者最後一次儲存標記的時間、標記方式（有標才會有） |
| `preview_questions` | 使用者問過的問題的預覽：開頭五個和最後兩個，`[{ "i": 訊息位置（0 起）, "text": 最多 200 字 }]`。只是預覽，完整內容看 `conversation.jsonl`（v0.8.0 起；較早的可能沒有） |
| `retrieval_excerpt_version` / `retrieval_excerpt` | 選用的程式摘錄 v1：最後最多 3 則 author 訊息、最後一則 assistant 的原始小標題及開頭摘錄。含原文文字指紋與訊息數，`i` 為位置（0 起）。不是摘要、判斷或作者確認。舊紀錄可用清單頁補上。 |

同一段對話可能有好幾行（例如先批量進 inbox，之後又單段擷取進討論資料夾）。新版以有證據的完整 platform:conversation_id 作為 conversation_key，實質變動保留新 snapshot，完全相同且可核對的擷取不新增副本。capture_revision 表示擷取版本，content_revision 表示跨擷取的訊息內容版本，不能當作既有 AT 六階段分析的本機 source_revision。具體引用仍要使用實際 repository、folder、commit、local source_revision 和訊息位置。

全域對話索引是擷取與補檢索摘錄時由程式產生的資料查找入口，只有來源路徑、紀錄與檔案存在狀態等，不含使用者判斷。別的工具或人工修改後若索引需要刷新，可在資料倉庫的本機 checkout 使用方法倉庫 maintenance/rebuild-conversation-catalog.cjs。不要手動覆寫產生的索引，也不重寫原文／標記。詳見 After-thinking 的 docs/conversation-catalog.md。

## inbox/labels.json（使用者的整理狀態）

使用者在擴充功能的對話清單裡設定的，**是使用者的判斷**：

- `labels[]`：使用者自訂的標籤（`id`、`name`、`color`）。陣列的順序就是使用者的優先順序。
- `conversations`：以資料夾（和 `index.jsonl` 的 `folder` 相同）為 key：
  - `status`：`done`（已整理）或 `skip`（不用整理）；沒有這個欄位就是未處理。
  - `skip_reason`：不用整理的理由，`chat`（閒聊）、`duplicate`（重複）、`no_info`（沒什麼資訊）、`other`；`skip_note` 是補充說明。
  - `labels`：這段對話的標籤 `id`。`note`：使用者的備註。

挑要整理的對話時，跳過 `status: skip` 的；使用者有標「先整理」之類的標籤時，照標籤順序。不要自己改這個檔案，除非使用者要求。

## outline.json（使用者的標記）

使用者在擴充功能的「標記對話」頁自己做的。除了 `turn_hints`，**都是使用者的判斷，不是 AI 的推測**。整理這段對話時，有這個檔案就先讀它，照它的分組和重點走。

- `mode`：`multi_topic`（聊了好幾件事，看 `topics`）或 `single_topic`（一直在聊同一件事，看 `single_topic`）。兩種都可能有 `key_points`。
- `topics[]`：`id`（A、B…）、`name`、`note`（使用者的補充說明）、`messages`（屬於這個主題的 `message_id`，照順序）。AI 回覆預設和上一句使用者發言同組，使用者也可以把某則 AI 回覆另外分到別組。
- `topics[].also_messages`（v5 起）：主要放在別的主題、但使用者標了「也跟這個主題有關」的訊息。分組照主要主題（`messages`），整理這個主題時也要參考這些訊息，但不要把它們搬過來。
- `untagged`：還沒分到主題的訊息。
- `key_points[]`：使用者逐則標的關鍵，`speaker` 分出是使用者說的（`author`）還是 AI 說的（`assistant`）。
- `key_ranges[]`：使用者整段標成關鍵的段落（`from_message_id`、`to_message_id`、`messages`）。意思是「這一整段是核心」，不是段落裡每一句都逐句判斷過。
- `turns[]`：**使用者確認過**的轉向（`source: user`）。`hinted_by` 是確認前程式提示的理由（空的代表使用者自己標的）。
- `turn_hints[]`：程式提示、**使用者還沒確認**的可能轉向（`message_id`、`reasons`）。`reasons` 有 `keyword`（使用者的用詞，例如「其實」「不對」）和 `ai_response`（緊接著的 AI 回覆開頭像在修正方向）。只是提示，不能當成使用者的判斷。
- `dismissed_auto_turns[]`：程式提示過、使用者說不是轉向的。
- `notes[]`：使用者寫在某則訊息上的備註。
- `summary`：同樣內容的文字版，編號是依 `order` 排序後的位置（001 是第一則）。
- **每一項的來源**（v4 起）：`origin` 是 `user`（使用者自己標的）、`ai_confirmed`（AI 建議、使用者確認或改過）或 `ai_unreviewed`（AI 建議、使用者沒動，預設當作同意）。`ai_unreviewed` 另外有 `seen`：`false` 代表從沒出現在使用者的畫面上，可靠度較低。主題分配的來源在 `topics[].ai_unreviewed_messages`、`ai_confirmed_messages`、`unseen_ai_messages`，沒列到的是使用者自己標的；主題本身的來源在 `name_origin`。
- `ai_suggestion`：根據哪一版 AI 建議整理的（`generated_by`、`generated_at`、`content_fingerprint`、`snapshot`），以及 `rejected`：使用者改掉或刪掉的 AI 建議。被否決的建議，不要再當成使用者沒考慮過而提出來。

## outline.ai.json（AI 的建議）

AI 依使用者的要求先標的一版，格式是 `after-thinking/outline-suggestion`。**這只是給使用者審閱的建議，不是使用者的判斷**：分析時不要讀它當依據，也不能優先於 `outline.json`。使用者在擴充功能裡接受、修改或刪掉之後，結果才寫進 `outline.json`。

如果使用者請你（AI）寫這個檔案：照 `guides/outline-ai.md` 做，只寫 `<資料夾>/outline.ai.json`，不要動 `outline.json` 和 `source/`；`source_fingerprint` 照抄使用者給的值。分析時怎麼用 `outline.json`，見 After-thinking 倉庫的 `docs/user-outline.md`。
- `source.fingerprint`、`source.message_fingerprints`：做標記時原文的內容指紋（`[message_id, 指紋]`，有平台訊息編號時是 `[message_id, 指紋, platform_message_id]`，照順序）。內容對不上、但 `platform_message_id` 對得上的，是同一則訊息被重新整理過（例如清掉 ChatGPT 的版面語法），請使用者確認。重新擷取時 `message_id` 會照位置重編，同一個編號可能換成別的內容。讀標記前先比對：`source.fingerprint` 和目前原文算出來的不同時，代表原文變過，標記要用指紋對回去，對不上的先跟使用者確認，不要直接照編號用。
  - 指紋算法：字串 `說話者 + "\n" + 內容`，以 **UTF-16 編碼單位**（JavaScript 字串的 `length` 和 `charCodeAt`）計算。對每個單位做 FNV-1a 32 位元雜湊（起始值 `0x811c9dc5`，先 XOR 再乘 `0x01000193`，取 32 位元），寫成「單位數的 36 進位-8 位小寫十六進位」，例如 `40-56c897f4`。
  - 注意：不是 Python 的 `len()`。emoji 等字在 UTF-16 是 2 個單位，用字元數算會對不上。Python 要先 `s.encode("utf-16-le")`，每 2 bytes 當一個單位。
  - 整份的指紋：把每則的指紋照順序用 `|` 接起來當作內容，說話者當作 `all`，再算一次。
- `source.source_revision`：目前重新擷取不一定會增加這個數字，所以判斷原文有沒有變，以內容指紋為準。

## source/conversation.jsonl（對話原文）

每行一則訊息：`message_id`、`order`、`speaker`（`author` 是使用者，`assistant` 是 AI）、`content`、`timestamp`（找不到是 null）、`platform_message_id`，有附件時另有 `attachments`，AI 有引用網頁時另有 `sources`（見下面「AI 引用的來源網址」）。

`content` 裡的附件記號：

- `[附件：報告.pdf → attachments/01.pdf]`：使用者上傳的檔案，原檔在 `source/attachments/01.pdf`
- `[圖片：attachments/02.png]`：使用者上傳的圖片
- `[AI 生成的圖片：attachments/03.png]`：AI 畫的圖
- 後面寫「（未取得原檔）」的，原檔沒有抓到

使用者上傳的附件放在那則訊息開頭，AI 生成的放在那則回答結尾。

ChatGPT 回覆裡的版面語法在擷取時已經轉成一般文字（`metadata.yaml` 的 `capture.cleaning` 有 `chatgpt_ui_markup`），留下這些記號：`[來源 n]`（引用來源，網址在同一則訊息的 `sources`；較早擷取的只有 `[來源]`，網址沒有保留）、`[引用記憶]`（ChatGPT 用了它對使用者的記憶）、`[引用附件第 a–b 行]`、`[網路圖片：搜尋詞]`、`[圖表：標題]`；`（文字）` 原本是標籤。較早擷取的對話可能還留著 `<box>`、`<Cite/>` 這類原始語法。

ChatGPT 用 `<svg>` 畫的圖示存成 `[圖示]`（或 `[圖示：標題]`），下面每行 `- ` 是圖裡的一段文字，照原本順序；圖的版面（框線、箭頭的走向）沒有保留，要看排列請點回原對話（`metadata.yaml` 的 `capture.cleaning` 有 `chatgpt_svg_visuals`）。`[重複區塊：資料未能還原]` 代表這裡原本重複好幾次的內容，資料沒能讀出來，只留一份。較早擷取的對話可能有 `{item.t}`、`{s}` 這類空殼：那是圖示裡的文字當時沒抓到，重新擷取可以補回來。

Grok 回覆裡的 `<grok:render …>` 標籤在擷取時也已拿掉（`capture.cleaning` 有 `grok_render_markup`），引用換成 `[來源 n]`（較早擷取的只有 `[來源]`，網址沒有保留）。Grok 有分支時，`capture.branch_captured` 記下抓的是哪一條路線（`on_screen_path`、`on_screen_path_then_latest`、`url_rid_path`、`latest_path`）。

## AI 引用的來源網址

- `content` 裡的 `[來源 1]`、`[來源 1、2]`：AI 這句話引用的網頁。編號對到**同一則訊息**的 `sources` 清單（`n`、`url`、`title`）；編號只在那一則訊息內有效。
- `sources` 裡 `inline: false` 的：回答文字裡本來就有的連結（讀畫面擷取時，文字只剩標題，網址收在這裡），沒有對應的編號記號。
- `[來源：未取得網址]`：AI 在這裡引用了來源，但網站沒有提供網址。不要自己猜網址。
- `source/consulted-sources.jsonl`（有才會有）：AI 回答時**參考過、但沒有對到特定句子**的網頁清單，一行一則訊息（`message_id`、`sources: [{url, title}]`）。這份清單常常很長（一則回答幾十個），所以不放在對話原文裡；對話原文那則訊息只有 `consulted_sources`（數量）。平常讀對話不用載入它，要查「這則回答可能根據哪些網頁」時才讀。它不代表 AI 的某句話出自某個網頁。
- `metadata.yaml` 的 `capture.source_links`：`total`（跟著訊息存的）、`consulted`（獨立檔案裡的）、`unresolved`（沒取得網址的引用）。

## 怎麼找東西

- 依時間：看 `inbox/<年-月>/`，或用 `index.jsonl` 的 `started_at`。
- 依主題：先用 `title`、`preview_questions`、`retrieval_excerpt` 搜尋（程式摘錄，不等於結論）；有 `digest.ai.json` 時可查 AI 生成的關鍵詞，再回到原文核對。未標記的對話仍可以是有用的候選。
- 依內容：在 `inbox/` 與討論資料夾中搜尋 `conversation.jsonl`。跨文章只以實際文章來源紀錄（例如 display-AT 的 trace.yaml）判斷是否引用，另行標示 AI 猜測的概念關聯。
- 圖片和檔案：`attachments/` 裡的原檔，對應到訊息裡的記號。

## 交接與輕量檢索

- 標記頁從 GitHub 開啟後，可以按「下載交接版 Markdown」取得已載入原文、最後提問／回答摘錄、來源資訊、已儲存且指紋相符的標記（逐項顯示 origin）。未存草稿不包含；附件原檔與完整外部參考清單仍在 source/。它是即時產生的閱讀副本，不在 GitHub 多存一份原文。離線 ZIP 中也有閱讀版和快速導覽。
- 若使用者明確要求 AI 幫忙做檢索摘要，先讀 guides/digest-ai.md（舊倉庫沒有時，請讀方法倉庫 apps/chrome-extension/digest-ai-guide.md），在該段對話資料夾寫入 digest.ai.json。此產物只作為檢索線索，不是 outline.json、不屬於正式 AT 六階段輸出。
- 檢索摘要中的 AI 判斷要保留來源訊息 ID、原文文字指紋、生成者、時間及 ai_unreviewed；對話變動後失效，找不到明確結論時留 null，不假裝已討論完。搜尋後核對原文及正式標記，不靠摘要判斷作者歸屬。

## 給 AI 的規則

- `source/` 底下的檔案是原始紀錄，不要修改。
- 分類、摘要、整理的結果另外寫成新檔案，不要寫進 `source/`。
- `outline.json` 是使用者的標記，不要自己改寫；有不同看法時另外提出，讓使用者決定。要提建議，就寫成 `outline.ai.json`。
- 要分析某段討論時，依照 After-thinking 倉庫的 `AGENTS.md` 執行。

## v0.9.0 桌面標記與小節重點

新版標記工作台把主題選擇移到每則訊息下方，右側保留詳細審查與備註。主要主題仍記在 `topics[].messages`，其他相關主題記在 `topics[].also_messages`；不要將交叉參照視為另一份原文。

`outline.json` 第 6 版可多出 `section_key_points[]`：它記錄作者指定的 **AI 回覆內某個 Markdown 小節**，包含 `message_id`、`message_fingerprint`（整則訊息指紋）、`heading`、`level`、`heading_start`、`section_end`、`section_fingerprint` 與 `origin`。這是「局部關鍵」，不代表整則 AI 回覆皆重要。分析時應回到 `source/conversation.jsonl` 閱讀該節內容，不能只憑標題猜測結論。

讀取前請先核對訊息及小節指紋。不匹配的小節保存在 `unmatched_section_key_points[]`，不能擅自對應到相似標題。舊版沒有這兩個欄位是正常情況，不影響原有標記。

## AI 引用的來源網址（Source links）

- 在新的 `source/conversation.jsonl` 裡，AI 訊息可包含 `sources: [{n,url,title,inline}]`，其中 `[來源 n]` 對應**同一則訊息**的 `sources[].n`。數字跨訊息不共用；多個引用可寫成 `[來源 1、2]`。
- `[來源：未取得網址]` 代表擷取時無法確認網站地址。不要根據標題猜測或虛構來源；過去的紀錄可能只有 `[來源]`，同樣不表示網址已保存。
- `source/consulted-sources.jsonl` 是可選的獨立檔案。一行一則 AI 訊息，含 `message_id`、`platform_message_id` 與 `sources: [{url,title}]`；這是 AI 曾查詢或參考的網頁，**不代表特定句子引用它**。原訊息僅保存 `consulted_sources` 數量，節省標記時的讀取量。
- `metadata.yaml` 的 `capture.source_links` 記錄 `total/consulted/unresolved` 統計；`capture.source_probe` 僅供故障排查。遇到來源變動或舊 `outline.json` 指紋不符時，停止覆寫並要求人工核對。
- 引用網址是外部證據線索，不能直接推斷為人類、AI 或外部首先提出該觀點，也不能推斷使用者已同意 AI 的結論。引用歸屬、觀點來源及作者採納程度分開分析。
