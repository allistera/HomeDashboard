# Dedridge — Home Dashboard

A smart-home dashboard built from the "Editorial Sheet" design concepts in
`Smart Home Dashboard.html`. One dense page per area, rules instead of cards,
type carries the hierarchy.

## Pages

- **Home** (`/`) — live headline, home status summary, room list with light toggles, house temp,
  Front Door camera, activity feed, and shortcuts (Get Jaicob / Night Time / Away).
- **Rooms** (`/rooms`) — room list on the left, the selected room's lights,
  climate, media, and activity as ruled rows on the right.
  Click a room's name or status on Home to open its details; its light toggle stays independent.
  The device list includes every device assigned directly to the room's Homey zone, with its
  type and availability. Light controls remain below the inventory. Device counts include all
  listed devices; additions, removals, renames, and zone moves update live.
- **Floors** (`/floors`) — the "God View": isometric floor plans of the ground
  and first floors with temperatures on the plan and live room callouts (lights, media, windows),
  a floor switcher, and a stairs shortcut. `/energy` redirects here.
- **Security** (`/security`) — arm state, camera wall, every door and window as
  a ruled row, presence, and today's events.
- **Automations** (`/automations`) — every Home Assistant automation, grouped by its Home Assistant
  category (Uncategorised last), with an AI-written summary of what it does, whether it is on, and
  when it last ran.

## Stack

- [Vue 3](https://vuejs.org) with TSX components (`@vitejs/plugin-vue-jsx`)
- TypeScript (strict)
- [Vue Router](https://router.vuejs.org) for the five pages
- [Pinia](https://pinia.vuejs.org) stores: `activity`, `rooms`, `security`, `settings`, `theme`
- [Vitest](https://vitest.dev) + Vue Test Utils
- [oxlint](https://oxc.rs) for linting
- [oxfmt](https://oxc.rs) formats TypeScript/TSX; [Prettier](https://prettier.io)
  formats CSS, HTML, JSON, and Markdown

## Home Assistant connection

Open **Settings** in the dashboard and enter the base URL of your Home Assistant instance and a
long-lived access token from **Profile → Security**. The dashboard stores these values in the current
browser. An HTTPS dashboard needs an HTTPS Home Assistant URL.

The dashboard uses the [Home Assistant WebSocket API](https://developers.home-assistant.io/docs/api/websocket/)
to validate credentials, subscribe to entity updates, and send actions. It labels the disconnected
view as demo data. The warning below the top bar reports connection failures, reconnect attempts,
and failed actions.

## Home Assistant bindings

The dashboard's room, weather, presence, and security bindings are in
[`src/config/homeAssistant.ts`](src/config/homeAssistant.ts). Edit a room's `deviceAllowlist` to
choose which Home Assistant entity IDs appear in its **Devices** list and counts. Each row displays
the entity’s current state, including its unit when available. An empty list shows no devices. Room cameras and activity use Home Assistant area assignments. The Living room prefers the front door camera (`camera.front_door_live`) when present.
Room temperatures appear in the subtitle and are excluded from the Devices list and counts.
Media players appear in the room’s playback controls and are excluded from the Devices list and counts.
Light entities appear under **Lights** and are excluded from device counts. The living room’s **Christmas Tree** toggle uses the Home Assistant light group
`light.living_room_christmas_tree_lights_2`. It shows on when either member is on
(`light.living_room_christmas_tree` or `light.living_room_tree_top_lights`). The Kitchen and Bathroom
toggles use `switch.kitchen_light` and `switch.bathroom_light` for on/off control.
Select a light's colour swatch to adjust
its colour or white temperature, depending on the modes the light reports. **Apply to room**
sends the selected setting to every compatible light in that room. Click a light's name to see **Scenes** when available.
Selecting a Home Assistant scene activates it for all its members. Selecting a light effect applies
it to that light alone. A room's `deviceTargets` maps a
device to its target sensors: the Living room presence sensor row shows how many of its three
`target_N_active` sensors are on ("1 target", "No targets") instead of on/off, and falls back to
the plain state when the target sensors are unavailable. Main Bedroom uses its temperature and humidity
sensor and Hue Tap Dial entities. The security camera wall discovers camera
entities. Contact sensors report open or closed. Lock controls appear only for an available
lock entity. Without a lock entity, the Floors page reports the front door's contact sensor
(open, closed, or unavailable). Cameras listed in `securityPageBindings.hiddenCameras` are left off
the Security page.

The homepage headline updates as Home Assistant reports connection, door, and lighting changes.
**Indoor Temp** displays the live indoor average from `sensor.average_indoor_temperature`.
The dashboard and Garden room both display the current `temperature` attribute of `weather.home`.

The drying-weather reminder reads `binary_sensor.good_drying_weather`. In Home Assistant,
**Update Drying Weather Forecast** checks the hourly forecast from `weather.home` through local
midnight every 15 minutes. The reminder displays unavailable when the forecast cannot determine
whether it will rain.

The Get Jaicob shortcut stays disabled until it has a Home Assistant action. Night Time applies the
living room's Relax scene. The Away shortcut turns off the mapped lights and can arm the configured
alarm panel. The Security page's **Home**, **Away**,
and **Disarm** buttons control Alarmo, and the selected mode follows Home Assistant's reported state.

## Automations

The Automations page lists the `automation.*` entities Home Assistant reports and reads each one's
category and configuration over the WebSocket API (`config/category_registry/list`,
`config/entity_registry/get_entries`, `automation/config`; reading configurations needs an
administrator token). Summaries come from Home Assistant's AI Task integration
(`ai_task.generate_data`) using `automationsPageBindings.aiTaskEntity`, so no AI credentials are
stored in the browser. They are requested one at a time and cached in this browser per
automation, so a summary is regenerated only when that automation's configuration changes. The
configured entity is OpenAI AI Task; Claude AI Task works too once its Anthropic account has
credit.

## Activity and cameras

The homepage Activity feed shows Home Assistant logbook entries from the previous 24 hours and follows
new events for `homePageBindings.activityEntityIds`. Event times use a 24-hour clock. It shows the newest complete rows that fit above
the media controls. The Home view starts `camera.front_door_live` over WebRTC when it
loads. If the live picture is still starting after five seconds, the homepage also starts Home
Assistant's HLS stream and keeps whichever plays first. The Security grid uses `camera.back_garden_back_garden`
for its Front door tile and starts HLS after WebRTC fails. A WebRTC connection that fails
after negotiation (for example an ICE failure) is reported straight away instead of waiting for a
timeout. If both streams fail, previews retry WebRTC once and then show the latest available
snapshot. An enlarged viewer that starts its own WebRTC session falls back to the camera's stream
or snapshot if no picture plays within 30 seconds. Enlarged viewers reuse the preview's WebRTC stream. For HLS, the inline player is detached
while the enlarged viewer is open so only one player fetches and processes that stream.

## Performance behavior

- Home Assistant synchronization compares entity references and caches room membership. Only
  affected room fields and security lists are refreshed; unchanged display models keep their
  references. Entity additions/removals, area moves, URL changes, and reconnects still refresh
  the affected bindings.
- Turning many lights on or off (All lights, room toggles, scenes, Away) sends one Home Assistant
  action per domain and brightness level instead of one per light. A rejected action restores
  every light it included.
- Saving Settings reuses the connection that validated the URL and token instead of opening a
  second one.
- Home Assistant snapshots are applied as one Pinia patch per store; services change store state
  only through store actions and patches.
- Brightness sliders show local feedback immediately. While dragging, commands are sent at most
  once per 125 ms, with a final flush on release, change, or blur. Queued values are cancelled on
  room changes, power toggles, and unmount.
- Security camera previews start within 100 px of the viewport and stop when they leave that
  margin. Snapshot polling pauses offscreen too. Enlarged viewers remain active while open;
  document visibility still stops live playback. Browsers without `IntersectionObserver` retain
  the previous preview behavior.
- HLS uses the lazily loaded `hls.js/light` distribution and enables worker processing. This
  targets ordinary camera streams, not alternate audio tracks, subtitles, or DRM. Native HLS
  remains preferred when the browser reports reliable support. If adding a Content Security
  Policy, permit blob workers (`worker-src 'self' blob:`); HLS.js falls back to main-thread
  processing if a worker cannot start.
- Registry events are debounced for 150 ms. Only one registry refresh runs at a time, with one
  follow-up after changes received during an outstanding request. Disconnects discard pending
  timers and stale responses.

## Security headers

`vercel.json` sends a Content Security Policy and related headers. The Home Assistant address is
chosen at runtime, so the policy allows HTTPS images and media and HTTPS/WSS connections to any
host, `blob:` workers for HLS, and inline styles for Vue style bindings. Scripts load only from the
dashboard itself, and the page cannot be framed. Because the access token is stored in the
browser, keep `script-src` restricted when changing the policy.

## Theme

The theme button cycles Light, Dark and System. The choice is saved in this browser.

## Commands

Use Node.js 22.22.2 or newer in the 22.x line, 24.15.0 or newer in the 24.x line, or 26 and newer.

```sh
npm install
npm run dev          # start the dev server
npm run build        # typecheck + production build
npm test             # run the Vitest suite once
npm run lint         # oxlint
npm run format       # oxfmt (ts/tsx) + prettier (everything else)
npm run format:check # verify formatting without writing
```
