## 2.0.2

- Stop status polls when TCP drops and cancel pending work when the connection changes or is disabled. Each batch stops on its first failed send.
- Prevent overlapping memory copy commands from mixing together.
- Added an independent local UDP feedback port so multiple Eikos connections can use the same device port. Upgrades retain the previous local bind port.
- Preserve connection settings when Companion upgrades a button or page import without a connection configuration.
- Documented the input and memory values accepted in expression mode while preserving saved values.
- Restored the API 2.0 template workflow, added a separate regression test workflow, and enabled distributable build artifacts.
- Expanded setup, controls, upgrade, and troubleshooting documentation.

## 2.0.1

- Added an upgrade script so buttons created with v1.0.2 (legacy input, frame, logo and user preset actions) keep valid dropdown and number values.
- A forced status refresh no longer runs alongside a scheduled poll.
- Current / Next source variables now label frame and logo layers correctly, and show "Unknown" until the device has reported a value.
- Changing the connection settings now clears the previous device's variables and feedbacks straight away.
- Repository tooling aligned with the module template (.gitattributes, .gitignore, .prettierignore, husky pre-commit hook, CI workflow).

## 2.0.0

- Rebuilt for the current Companion module API, Node 22 runtime, and TypeScript toolchain.
- Added TCP and UDP lifecycle handling with reconnect status and response parsing.
- Added live state polling, feedbacks, and variables.
- Added comprehensive switching, layer, input, output, audio, memory, system, and custom controls.
- Added modern preset groups with source tally, frames, logos, memories, takes, output, and audio controls.
- Preserved the original action IDs for existing Companion configurations.
- Fixed the broken legacy input/frame preset action references and incorrect mappings for presets 5–8.
