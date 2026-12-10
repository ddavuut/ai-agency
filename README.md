# Pulse Room | Live Music Event Operations Agency
Course prototype. Lecturer approval is pending. A new application based on the eight bundled ai-employees 1.9.0 kits from Pulse Room V2. Original receipts, role sources, MIT license and trademarks notice live under kits/. team.json maps each installed kit to an event operations role. The eight original kits are read at startup. The application writes actual task events to SQLite, with no preloaded tasks or dashboard totals.

## Start on Windows
1. Install Node.js 24 or use an existing Node.js 24 runtime.
2. Extract the whole ZIP and double-click START.cmd. Open http://127.0.0.1:8080. Copy the temporary Boss password from the terminal. Keep the terminal open.
3. For open-ended specialist work and free-form chat, run Ollama and pull qwen3:4b (ollama pull qwen3:4b). Adjust OLLAMA_URL and OLLAMA_MODEL if needed. Timing checks and ledger queries run without a model. A failed model request blocks the task and can be retried. The model cannot confirm vendor bookings.
4. Task board → Assign a task → select Project Manager or Equipment Logistics. Enter a title, instructions and deadline. Select the equipment timing check and enter the event's soundcheck and delivery times. For a test case, enter CDJs, 19:00 soundcheck and 19:30 delivery on the same date. Manager assignment creates a linked specialist task. Watch the status and open the row for history.
5. In Chat, select Project Manager and ask “Which tasks are blocked and why?”. Try “Assign task to Crew Coordination: review the stage shifts, due tomorrow”. Reopen the blocked timing task, enter a confirmed earlier delivery, retry and verify the changed answer.
6. Reports shows daily/seven-day summaries and CSV. Employees shows workload and output today. Data persists under data/. Chat can answer in English. Status questions use stored records. Other questions require Ollama. Use specific event inputs for open-ended work.

## Google Sheet and daily email
Create a separate Google Apps Script project, paste google/Bridge.gs and run setup() under the reporting account. Authorize Sheets and Mail. Store the printed Sheet URL and private key separately. Deploy as Web app, execute as your account, allow requests to the deployment. Configure GOOGLE_BRIDGE_URL and GOOGLE_BRIDGE_KEY on the Node server and restart it. Never commit these values. The server retries queued updates, upserts rows by task ID, and tracks the daily email after 18:00 Riga time. Keep the app running for three separate reporting days. Verify receipt in your inbox and share the Sheet with viewer access. If Google returns an uncertain mail delivery status, verify the inbox before modifying the daily marker. Use a separate Sheet for each independent database.

## Hosting
Build the supplied Dockerfile on a Node-capable host with persistent storage mounted at /data. Set BOSS_PASSWORD to a strong secret, use HTTPS, set HOST=0.0.0.0, and expose the assigned PORT. Run exactly one app replica against that volume. Set OLLAMA_URL to a model server reachable from the container, and set both Google variables. A hosted container cannot reach the laptop's localhost. Keep the app online until grades are published. Give the lecturer the URL and password privately. Live deployment, Google evidence, lecturer approval, recording and final presentation must be verified separately. V2 marketing slides are obsolete for this topic.

## Live connection helpers
On Windows, finish Apps Script setup first, then run CONNECT-GOOGLE.cmd and restart START.cmd. CHECK-OLLAMA.cmd makes a real request to the selected model. RECORD-DEMO.cmd records your screen with optional microphone audio. Follow docs/Live-Demo.md for the final recording; it depends on a hosted URL and real Google evidence.

## Run both services on one Docker host
Install Docker with Compose. Put BOSS_PASSWORD in a private .env file in this directory. Also set GOOGLE_BRIDGE_URL and GOOGLE_BRIDGE_KEY there when available. Use docker compose up -d --build and docker compose logs dashboard pull-model to check startup. The model downloads into a volume. For production, place a TLS reverse proxy on this host in front of 127.0.0.1:8080, attach a domain and set COOKIE_SECURE=1 before recreating the dashboard. Persistent storage keeps the task DB and downloaded model. Keep this host on for daily reporting. Docker hosting requires an existing host and sufficient memory for qwen3:4b. Do not delete the volumes while collecting evidence.

## Published course dashboard
https://pulse-room-operations-dv8.uzayclt.chatgpt.site

The deployed Worker source and D1 migration are in hosted/. The current HTTPS instance uses persistent D1 records and a Boss login. The Node version runs separately for local development. The real hosted test produced tasks #4–6 on 9 November and demo tasks #7–10 on 10 December. Its transcript and a task ledger snapshot are in docs/live-evidence. Open-ended model tasks require a configured model endpoint. Demonstration inputs are fictional; database records come from executing the application.

For the public instance, open Reports → Connect Google Sheets and daily email. Download the personalized Apps Script and run setup in your own Google account. This creates a Sheet from the live ledger, syncs every five minutes and schedules an evening email. Keep the personalized script private. The generic source without its runtime credential is under hosted/google/. Do not commit your private script, demo credentials or email screenshots.

Davud's task ledger: https://docs.google.com/spreadsheets/d/1wk-B9bmVpKjU2JicFdKn_Qwq8wAszrSkxzzN_gBQKSk/edit
On 9 November 2026 all six hosted task IDs and their statuses were copied to the Tasks tab and read back for verification. The Site's daily report schedule was enabled at 18:00 Europe/Riga.

Update, 10 December 2026: demo tasks #7–#10 ran on the hosted instance (two Project Manager → Equipment Logistics delegations: a CDJ delivery clash and a microphone delivery check). All ten task IDs appear in the Tasks tab with status Completed; the snapshot in docs/live-evidence/Task-ledger.csv matches it. The Sheet holds one daily report tab per day from 9 November to 9 December 2026 with per-employee KPIs. Those daily tabs record that no email was sent, because the connected Gmail belonged to another account; email receipt still has to be confirmed in the inbox before it is claimed. The downloaded Apps Script uses this same ledger ID. Running setup also installs five-minute synchronization and daily email from the executing Google account.
