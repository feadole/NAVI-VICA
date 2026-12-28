# NAVI-BI display connection

NAVI-BI is an optional accessory. VICA keeps running on the current phone or web browser. Sign-in, commands, captions, reading, directions and care use the existing VICA screens and permissions. A person can use these tools without pairing anything.

The design report and speaker script describe an aircraft sending video and audio over Wi-Fi to the phone. The supplied materials do not define a wire protocol or provide radio firmware. The app implements the **browser side of a proposed Bluetooth Low Energy display profile**. An accessory needs compatible firmware to connect. The camera, live audio stream, wristband and flight systems remain outside this connection. The app cannot start a motor, steer or verify aircraft safety.

## Camera input

On a browser that supports camera selection, open **NAVI-BI → Camera input → Find cameras**. Grant access if prompted. Discovery can briefly activate video. Select a camera exposed by the operating system. **Detect** and **Read text** request the chosen camera by its exact ID for the current profile session. If the camera is absent or the browser cannot verify its ID, return here and choose the default camera. Choosing a camera alone does not establish a display connection. A private Wi-Fi stream requires a driver or bridge that presents it as a camera.

## Connection and privacy

Open the app over HTTPS in a browser with [Web Bluetooth](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) support. On a stationary test display, enable Bluetooth and advertise the display service. Open NAVI-BI in VICA and request a connection. Confirm your device in the browser chooser. A blocked or unsupported browser, including Safari on iPhone, can still use the app independently. The native clients have no Bluetooth adapter for this profile.

The app never scans in the background, silently reconnects or stores a device identifier. A successful handshake confirms compatibility only. Bluetooth advertisements and version strings can be copied. Pair only with a trusted device and use authenticated pairing and encrypted access on the hardware. The browser may retain device permission after disconnection. Revoke that permission in site settings if needed.

A connection alone sends no cues. The app can send a fixed visual signal on an explicit request or while the user has enabled supported cues for the current connection. With **Share activity signals** enabled, this app sends generic ready signals for non-private replies, attention signals for walking updates, and pause or arrival signals. No turn instruction or medication cue is sent automatically. Switching accounts or hiding the page disconnects the display and clears consent. The transport cannot carry a medicine name, conversation, typed text, image, account data, route or GPS coordinates. A successful write means the Bluetooth server acknowledged a packet. It cannot confirm that a person saw the display.

## Proposed GATT contract, version 1

Advertise a device name beginning with `NAVI-BI` and the primary service UUID below. Characteristics belong to that service.

| Attribute | UUID | Operation |
| --- | --- | --- |
| Display service | `6b6b3e59-e661-46cd-827f-137bbef51827` | Discover |
| Identity | `6b6b3e5a-e661-46cd-827f-137bbef51827` | Read |
| Display cue | `6b6b3e5b-e661-46cd-827f-137bbef51827` | Write with response |

The identity response is exactly nine bytes in hexadecimal, `4e 41 56 49 2d 42 49 01 01`. The first seven encode NAVI-BI in ASCII. The last two indicate version 1 and display capability 1. Reject any other response. The GATT server must remain connected and support acknowledged writes before VICA displays connected status.

Each cue is two bytes. The first is `01`. The second selects a visual symbol from the table. Reject other values, lengths and versions. Display cues must have no connection to the flight controller or actuators. Clear old symbols promptly when the link is lost or a cue expires. A turn symbol refers only to the person's on-screen walking guidance.

| Second byte | Symbol |
| --- | --- |
| 01 | Ready |
| 02 | Attention |
| 03 | Check-in |
| 04 | Medicine |
| 05 | Left turn |
| 06 | Right turn |
| 07 | Near destination |
| 08 | Paused |

VICA allows 12 seconds for the handshake after selection and five seconds for each write. It sends at most one write at a time and drops overlapping cues. It does not queue or automatically retry them. A lost connection requires explicit reconnection. Keep using the guidance on the phone and established mobility aids. Never rely on display signals to judge whether a path or crossing is clear.

## Verification

Run `node --experimental-strip-types tests/accessory.test.mjs` from the frontend directory. The simulated radio checks unsupported devices, the service filter, exact protocol matching, fixed payloads, disconnects, rejection, delayed requests and sign-out races. Physical compatibility needs a separate bench test with the intended display and its firmware. Keep propulsion disconnected during hardware tests.
