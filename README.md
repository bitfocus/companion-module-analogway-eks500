# Analog Way Eikos EKS500 for Bitfocus Companion

Control the original Analog Way Eikos EKS500 video switcher over Ethernet. Use Companion buttons for TAKE, Preview source selection, frames, logos, and memory recall. Build custom controls for layers, inputs, outputs, audio, and other documented Eikos parameters. Use device replies to show source tally, signal and freeze state, and other status on buttons.

## Compatibility

The 2.x module requires Companion 4.3 or later and uses Companion API 2.0 and Node 22. It targets the original Eikos EKS500. Eikos² and other Analog Way models are outside the supported scope. This release candidate was exercised with simulated TCP and UDP devices. Hardware and firmware verification is pending.

## Connect the switcher

1. On the Eikos, select **LAN** under **Control → RS232/LAN**. Under **Control → LAN setup**, confirm the device address, device port, and TCP/UDP mode. Use TCP for a new setup where possible.
2. Add an **Analog Way Eikos EKS500** connection in Companion. Enter the switcher IP address and **Eikos device port** (normally `10500`), and match the switcher's protocol.
3. For UDP, set the Eikos **Remote Address** to the Companion computer's IP address and **Remote Port** to the connection's **Local UDP feedback port**. Give each UDP connection on the same Companion host a different local port. Each switcher can still use `10500` as its device port.
4. Drag a Preview source and a TAKE button from the connection's presets. Select the source, verify it on Preview, and press TAKE to bring it to Program in Mixer mode.

See the [Companion help](companion/HELP.md) for controls, expression values, variables, troubleshooting, and upgrade details. See the [changelog](companion/CHANGELOG.md) for release history.

- [Analog Way Eikos user manual](https://www.avace.com/pdf/Analog%20Way%20EKS500%20User%20Manual.pdf)
- [Analog Way Eikos Programmer’s Guide](https://analog-way.manymanuals.fr/audio/eikos-eks500-programmer-039-s-guide/user-manual-31602)
- [Report an issue](https://github.com/bitfocus/companion-module-analogway-eks500/issues)

## Development

Use Node.js 22.20 or newer in the Node 22 line, Corepack, and the Yarn version pinned in `package.json`.

```sh
corepack enable
yarn install --immutable
yarn build
yarn lint
yarn test
yarn companion-module-check
yarn package
```

`yarn test` builds the module and runs protocol, upgrade, and loopback transport tests. `yarn package` creates the installable module archive. The shared GitHub workflow publishes the same package form as the `pkg` artifact with `pkg.tgz` inside. Published GitHub releases run a separate workflow to attach a versioned archive. The [Companion module registry](https://developer.bitfocus.io/api/v1/modules/module/analogway-eks500/releases) lists the versions approved for in-app distribution.
