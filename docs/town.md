# How a Town works

A Town is a live conversation attached to a channel post. Try **New post → Start Town**. A second member can use **Join Town** in the feed or the live indicator at the top right of the channel. The original channel stays in the bottom bar as you navigate.

## Follow two people through a Town

Imagine Alex opens a Town in #general and Sam joins. Three systems share the work.

| System | Job | Lifetime |
| --- | --- | --- |
| Workspace object storage | Stores Alex’s Town post, replies and reactions. Checks who can see the channel. | The message can outlive the call. |
| Workspace object sockets | Coordinate membership and pair browsers over WebSockets. | A Town lasts while at least one participant socket remains. |
| WebRTC in each browser | Captures and plays media. Negotiates a network path for each pair. | Capture lasts until the user stops it or leaves. |

```mermaid
sequenceDiagram
    participant A as Alex
    participant W as Worker
    participant R as Workspace object
    participant D as Workspace tables
    participant S as Sam
    A->>W: Open WebSocket for #general
    W->>R: Verified session and membership
    A->>R: Start after microphone permission
    R->>D: Check access and insert Town post
    D-->>R: Post 42
    R-->>S: Feed changed
    S->>W: Request permitted posts
    W-->>S: Post 42 with one participant
    S->>W: Open WebSocket for #general
    W->>R: Verified session and membership
    S->>R: Join post 42 after microphone permission
    R->>D: Recheck channel access
    R-->>A: Participant list
    R-->>S: Participant list
    A->>R: Offer for Sam
    R->>S: Forward offer
    S->>R: Answer for Alex
    R->>A: Forward answer
    A<<->>R: ICE candidates
    R<<->>S: ICE candidates
    A<<->>S: WebRTC audio, camera and screen
```

The arrows to the room represent WebSocket messages over the connections accepted by the Worker. The final media path can also use a TURN relay.

## Read the code in this order

1. **Start from the composer.** [TownButton](../apps/web/src/features/town/live-room.tsx) calls [useCall](../apps/web/src/features/town/use-call.ts). The browser requests a microphone. Only after the socket opens and permission succeeds does it send a start or join command. Starting sends a separate invitation and leaves the current draft untouched.
2. **Find the room.** The client first asks [realtime.ticket](../apps/api/src/modules/realtime/procedures.ts) for a signed one-minute ticket. The [Worker](../apps/api/src/index.ts) routes the upgrade to [upgrade](../apps/api/src/modules/realtime/gateway.ts), which verifies the ticket, the session and the membership. `getByName(workspace.id)` selects one Durable Object for this workspace. It tags each call socket with its channel ID.
3. **Create one invitation.** The workspace object's [Room](../apps/api/src/modules/realtime/room.ts) checks [access](../apps/api/src/modules/realtime/town-access.ts), then checks for a live Town and inserts a post with the Town flag in one synchronous step. Joining requires that exact live post ID. Typing “Started a Town” in an ordinary message cannot create an invitation. A second start cannot create a competing live Town.
4. **Keep the feed current.** Each participant socket carries its Town post ID and peer state as a [WebSocket attachment](https://developers.cloudflare.com/durable-objects/best-practices/websockets/). These survive object hibernation. A join or departure records a `town.changed` count, which feeds patch in place. The [feed operation](../apps/api/src/modules/posts/operations.ts) reads visible posts and adds counts from the room’s snapshot, in the same object. The header gets the current channel count from the workspace socket, which watches the open channel. Only participants get names and media states. Once the last person leaves, the message shows **Town ended**.
5. **Connect the browsers.** In [CallMedia](../apps/web/src/features/town/call/media.ts), each pair compares its random peer IDs. The lower ID sends an offer describing media formats. The other side answers. Both exchange ICE candidates, possible network addresses for reaching one another. The room forwards each [signaling message](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Signaling_and_video_calling) to its specific recipient in that channel. A stalled connection gets up to two [ICE restarts](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/restartIce).
6. **Control the media.** The offer reserves two [video transceivers](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/addTransceiver), one for camera and one for screen. Each has a sender and a receiver. The browser uses [replaceTrack](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpSender/replaceTrack) to switch each source independently. Late joiners receive active sources when their connection is ready. The [screen picker](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia) is opened only by **Share screen** on supported browsers. Screen sharing sends video only. Muting disables the microphone track, leaving the camera and screen alone.
7. **Switch channels.** The [workspace layout](../apps/web/src/routes/$workspace/route.tsx) keeps the media and the participation socket alive. The [workspace socket](../apps/web/src/store/room.ts) stays open and subscribes to the channel you are viewing. If Alex goes to #design, Sam still hears Alex and #design members gain no access to #general. The [bottom bar](../apps/web/src/features/town/town-dock.tsx) links back to #general.
8. **Leave safely.** Leaving closes peer connections and stops capture, including devices that finish opening after cancellation. A page reload, sign-out, workspace switch or loss of the participation socket requires an explicit rejoin. Access changes can disconnect a member even while viewing another channel. The room rechecks active permissions every minute.

## Distributed cameras and screen sharing

[VideoDistribution](../apps/web/src/features/town/call/video/distribution.ts) carries every active camera and a single shared screen over one data channel per existing peer connection. Each [distributed track](../apps/web/src/features/town/call/video/track.ts) has its own session, encoder or decoder, helpers and playback reports. The room roster authorizes publishers and viewers. The existing channel label stays compatible with screen-only clients. They continue to use native video for cameras.

A publisher needs five compatible helpers on direct paths. Devices reporting mobile or data saver mode can watch without forwarding. Each camera chooses helpers spaced around the sorted participant IDs, starting after its own ID. When all 50 participants publish cameras and all direct connections are ready and eligible at startup, each browser forwards one piece for five different cameras. A viewer whose direct connection opens later can join the active stream without restarting the encoder.

The browser uses WebCodecs to encode each distributed source once with VP8. Each group of four pieces gets a fifth XOR repair piece. Each helper forwards its piece once to the other viewers. Any four pieces reconstruct the group. Viewers check a SHA-256 digest sent directly by the publisher before decoding. Video, frame descriptions and playback reports stay between browsers. The Worker and Durable Object handle admission, connection setup, roster changes and on/off events.

### Quality and recovery

[Camera settings](../apps/web/src/features/town/call/video/codecs.ts) adapt as people turn their cameras on and off. These are targets for a landscape camera. The browser preserves the aspect ratio and avoids upscaling.

| Active cameras | Maximum dimensions | Target fps | Target bitrate per camera |
| --- | --- | --- | --- |
| 1–3 | 640 × 360 | 24 | 420 kbps |
| 4–8 | 480 × 270 | 15 | 240 kbps |
| 9–16 | 320 × 180 | 12 | 140 kbps |
| 17–25 | 256 × 144 | 10 | 90 kbps |
| 26–36 | 192 × 108 | 8 | 65 kbps |
| 37–50 | 160 × 90 | 6 | 45 kbps |

If most viewers fall behind, the camera skips frames before encoding while continuing to send periodic key frames. Screen sharing targets 1920 × 1080 at 15 fps and 1.2 Mbps. Above 25 participants, the screen keeps the same maximum resolution and targets 8 fps and 600 kbps to limit helper upload. A second simultaneous screen switches both screens to native video. Camera sessions continue independently.

A small call or an incompatible browser uses native video. Helpers skip TURN paths and congested queues. A full room allows about ten seconds for the first frame while helper connections open. Once playback starts, a viewer that stops reporting playback for about five seconds falls back individually. If fewer than four lanes remain or the encoder fails, that source switches to native video for everyone. Native camera senders request lower resolution and bitrate for larger grids where supported. Joining or leaving replaces the distribution plans. Stopping a source releases its encoder, decoders, cloned capture track and canvas streams.

## Verify it yourself

Use localhost or HTTPS and two different accounts. Open browser developer tools, then Network → WS. Start a Town while watching the messages. The page socket receives counts. The second socket receives the roster, offers, answers and ICE candidates. Keep these messages private because they may include network addresses.

In Chromium, open `chrome://webrtc-internals` before joining. Look for a connected peer and increasing inbound audio bytes. Turn on a camera and share a window. Watch the two video tracks gain decoded frames. Switch channels and check that the same peer connection continues. Stop sharing from the browser toolbar, then leave from both accounts. The camera and microphone indicators should disappear.

For distributed video, join from six or more desktop Chromium sessions on direct paths. Enable several cameras and share one window. Look for increasing bytes on channels labeled `town-screen-v1` with no equivalent outbound RTP stream for distributed viewers. Turn off one camera while keeping the screen active, leave from a helper, then rejoin. Verify that the other streams continue, and that each stopped source releases its device.

## Network and scaling limits

The 50-person admission limit includes the host. A full Town has 1,225 pairwise connections, 49 per browser. Audio and native fallback use a separate sender per recipient. Each viewer may still need to decode 49 cameras. Test with representative devices and networks before relying on a full room. Distribution reduces repeated encoding for a publisher and shifts upload to helpers. The repair pieces add 25% to total frame payload. With 49 distributed viewers and a 600 kbps screen, the presenter sends about 750 kbps of frame data and each helper forwards about 7.2 Mbps to the other 48 viewers. These figures exclude frame descriptions, protocol overhead and retries.

The Worker handles admission and the room coordinates signaling. Above ten participants, each browser spaces its outgoing offers 150 ms apart to spread the work of joining. Incoming offers are handled immediately. Browsers wait up to 100 ms to include early ICE candidates with the offer or answer. Later candidates travel separately. The room indexes live participants by channel and peer ID, rebuilding that index from socket attachments after hibernation. Each target is checked against the current Town. Watch join bursts and reconnects in [Durable Objects metrics](https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/) and check the [per-object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) when sizing a deployment. One object serves all the channels of a workspace.

Direct connections use Cloudflare STUN to discover possible addresses. Direct peers may learn one another’s network addresses. When a firewall or network blocks the direct path, [TURN](https://developers.cloudflare.com/realtime/turn/what-is-turn/) provides a relay. The relay is optional and may incur provider charges.

To enable it, configure the Worker secrets `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` from a [Cloudflare Realtime TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/). For local development use the existing private environment file. The [server](../apps/api/src/modules/realtime/turn.ts) requests four-hour credentials and sends them only to the admitted participant. The long-lived key stays on the server. Missing keys or an unavailable credential service leave the browser using direct connections. Very long Towns may need a rejoin for fresh relay credentials.

TownSqr stores the invitation and its thread in D1. It does not save media, transcripts, signaling descriptions or ICE candidates there.
