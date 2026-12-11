# Analog Way Eikos EKS500

Control the original Eikos EKS500 over TCP or UDP. This version requires Companion 4.3 or later.

## Configuration

In the Eikos **Control** menu, set **RS232/LAN** to **LAN**. Check the address, port, and protocol in **LAN setup**.

| Companion setting         | What to enter                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Eikos IP address          | The switcher's LAN IP address                                                                                                                          |
| Eikos device port         | The switcher's **Device port**, normally `10500`                                                                                                       |
| Protocol                  | Match the Eikos LAN setup. Use TCP when possible.                                                                                                      |
| Feedback polling interval | `2000` ms by default. Set to `0` to disable recurring polls. Positive values below `500` ms are treated as `500` ms.                                   |
| Local UDP feedback port   | The port on the Companion host that receives replies. Set the Eikos **Remote Address** to the Companion host IP and its **Remote Port** to this value. |

Each UDP connection on the same Companion host needs a unique local feedback port. The Eikos device ports can all be `10500`. Companion reports the UDP connection as OK after it receives a protocol reply. UDP has no disconnect notification, so the last reported values can remain visible if the switcher stops responding.

The module reads monitored status on connection and after TCP reconnect. **Refresh all monitored status** requests the same status on demand, including when recurring polls are disabled. Short polling intervals can increase traffic to the switcher. Start with the default.

## Actions and button presets

- **Switching and layers** — TAKE, T-bar, and source selection for Program, Preview, Previous, or a memory. Layers include backgrounds, PIPs, logos, and audio. Available layers depend on the Eikos operating mode.
- **Memory** — Copy a preset to Program, Preview, or memory with full-preset or output-specific scope. The included memory buttons recall memories 1–8 to Preview. Wait for the current copy to finish before triggering another copy. The module logs a warning if a second copy is triggered while it is sending the first.
- **Input, layer, output, audio, and system parameters** — Freeze, auto-set, image and layer geometry, keying, transitions, output black and test patterns, audio routing and mute, operating mode, panel controls, and standby. Consult the Programmer’s Guide for parameter-specific values, indexes, and units.
- **Button presets** — Start with the included TAKE, Preview source, frame, logo, memory, output, and audio buttons. Preview source buttons can show a tally once the Eikos has reported that layer.

## Feedback and variables

The module monitors source selections on Current (Program) and Next (Preview), input signal and freeze, output black, audio mute, operating mode, TAKE availability, and frame/logo validity. The generic **Protocol parameter equals value** feedback uses cached replies. Use **Custom parameter read** to request a parameter outside the normal poll.

| Variables                                                  | Meaning                                                                                                                                |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `source_<preset>_<layer>`                                  | Reported source, with `0` for Current and `1` for Next. Shows `Unknown` before a reply.                                                |
| `signal_<source>`, `frozen_<source>`                       | Signal format code and freeze state. The suffix uses the source number shown by the device, such as `1` for Input 1 and `9` for DVI 1. |
| `output_black_<index>`, `audio_mute_<index>`               | Output blank and mute state, using zero-based output indexes.                                                                          |
| `device_type`, `ready`, `operating_mode`, `take_available` | Device identity and switching state.                                                                                                   |
| `frames_valid`, `logos_valid`                              | Device bitmasks for stored frames and logos.                                                                                           |
| `last_response`, `last_error`                              | Latest parsed protocol reply and most recent transport or protocol error.                                                              |

Use the connection's actual label in variable references, such as `$(eikos:operating_mode)` for a connection labelled `eikos`. Numeric status variables default to zero until the device reports them. TCP disconnect clears monitored values until the next reply.

## Expression values

Existing dropdown choices use these Eikos protocol values. Companion displays the mapping when you enable expression mode on the affected fields.

| Field                                                          | Expression values                                                                |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Input on freeze, auto-set, input parameter, and input feedback | Input 1–6 = `0`–`5`, DVI 1–2 = `8`–`9`, SDI 1–4 = `10`–`13`                      |
| Preset and Copy from/to                                        | Current/Program = `0`, Next/Preview = `1`, Previous = `2`, Memory 1–8 = `3`–`10` |
| Legacy memory recall                                           | Memory 1–8 = `3`–`10`                                                            |

## Custom protocol commands

Commands are case-sensitive and need no terminator. Reads use optional comma-separated indexes followed by the command code. Writes insert the value before the code. For example, `1,2,IN` reads the Preview background source and `1,2,4IN` selects Input 4 on it.

The raw command action sends the supplied text directly. The device protocol includes reset, firmware, image-deletion, and network-configuration commands. Check the [Eikos Programmer’s Guide](https://analog-way.manymanuals.fr/audio/eikos-eks500-programmer-039-s-guide/user-manual-31602) before using advanced commands.

## Upgrading and troubleshooting

- **From 1.0.2** — Existing TAKE, background, PIP, frame, logo, and memory buttons keep their action IDs. Companion converts the old text choices to numbers and retains the saved IP address and transport. For UDP, verify that the switcher sends its replies to the Companion host and the configured local port.
- **From 2.0.0 or 2.0.1** — The new local UDP feedback port inherits the previous device port, which earlier 2.x versions used as the bind port.
- **UDP port already in use** — Pick an unused **Local UDP feedback port**, update the matching Eikos **Remote Port**, and check firewall rules for inbound UDP.
- **UDP waiting for an Eikos reply** — Check both sides' addresses and ports. Use **Refresh all monitored status** to send a new request.
- **TCP disconnected** — Check the Eikos network mode, address, and device port. The connection automatically attempts to reconnect.
