# Ocean Lab

**Browser-based optical spectroscopy with Ocean Optics instruments.** Ocean Lab reads spectra over WebUSB, maps detector pixels to wavelength using factory coefficients, and lets you inspect, save and export measurements. Acquisition and analysis run locally in JavaScript.

[Launch Ocean Lab](https://sidereumcorpus.github.io/Ocean-lab/) · [Illustrated user guide](https://sidereumcorpus.github.io/Ocean-lab/docs/guide.html) · [Technical reference](docs/technical.md) · [Hardware audit](AUDIT.md)

[![Annotated Ocean Lab workspace showing a simulated three-peak emission spectrum, acquisition controls and estimated light color](docs/workspace.svg)](https://sidereumcorpus.github.io/Ocean-lab/docs/guide.html#demo)

*Simulated emission spectrum. The numbered markers follow the walkthrough below.*

## Try it without a spectrometer

1. Open the [web app](https://sidereumcorpus.github.io/Ocean-lab/) and select **Try demo**.
2. Keep the integration time at **100,000 µs** (100 ms). Enter a sample label and select **Start live**.
3. Check the **LIVE** badge. Move along the trace and locate the strongest simulated peak near **546 nm**.
4. Choose **Save current frame** while the trace updates. Select **Stop**, then **Datasets → View** to inspect the saved spectrum. The first save creates a dataset if needed.
5. Switch the estimated light color between RGBA, CIELAB and HSL. The swatch combines the visible spectrum, so its color can differ from the color of the tallest peak.

## The measurement problem

A spectrum can appear correctly aligned in wavelength while its detector pixels are displaced. In a comparison with OceanView, an early USB4000 implementation showed a **21-pixel shift**. Adjusting the wavelength polynomial made the plotted peaks line up but left the pixel mismatch.

The current driver pairs the first 3,648 readout samples with factory polynomial indices 0–3,647. This preserves the OceanView export convention, including the masked prefix. The [audit’s paired-measurement analysis](AUDIT.md#152-correction-from-paired-oceanview-measurements) documents the correction and its limits.

## Instrument support

| Instrument | Acquisition path | Scope |
| --- | --- | --- |
| USB4000 | Legacy USB, product ID 0x1022 | 3,648 exported samples, full-speed or split high-speed transfers, factory wavelength and saturation data |
| Jaz | Legacy USB, product ID 0x2000 | 2,048 samples, one selected spectrometer channel per connection |
| STS-style OBP | Ocean Binary Protocol | Full, unbinned 16-bit spectra. Compatibility depends on model and firmware. |
| Demo | Generated locally | 1,024 simulated samples for exploring the workflow |

For USB acquisition, use Chrome or Edge over HTTPS or localhost. Windows requires WinUSB on the selected interface. See [connection instructions](https://sidereumcorpus.github.io/Ocean-lab/docs/guide.html#usb) before changing drivers. The vendor filter can list instruments whose protocol is unsupported.

## Measurement and data handling

- **Spectroscopy.** Capture a blocked dark spectrum and an unobstructed light reference to view transmittance or absorbance. Invalid ratios appear as gaps. [Reference procedure](https://sidereumcorpus.github.io/Ocean-lab/docs/guide.html#dark)
- **Wavelength alignment.** Fit a known line to estimate a constant offset. The correction applies to subsequent frames and leaves detector samples intact. One line cannot establish dispersion or curvature. [Worked example](https://sidereumcorpus.github.io/Ocean-lab/docs/guide.html#align)
- **Color estimation.** CIE 1931 2° integration and relative brightness normalization produce an approximate display color. Wavelength calibration alone does not correct the instrument’s spectral response. [Method and CIE data attribution](docs/technical.md#estimated-light-color)
- **Data ownership.** Frames and notes stay in IndexedDB on the current browser profile. CSV contains one row per pixel with acquisition metadata. JSON preserves a restorable dataset. Exported counts retain their processing metadata. Absorbance and transmittance are session views. [Saving and export](https://sidereumcorpus.github.io/Ocean-lab/docs/guide.html#save)

## Run locally

Serve the repository root with Python 3. On Windows, use `py` if that is your Python launcher.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000/). The static app requires no build step or package installation. GitHub Pages serves the same files from the root of the main branch.

## Verification and source map

With Node.js 22 or newer, run the syntax checks and test suite from the repository root.

```sh
npm run check
npm test
```

The [tests](tests/) exercise USB framing, calibration, disconnect handling, spectroscopy, color conversion and dataset round trips. USB transactions are mocked. Check behavior on the target instrument and firmware before relying on a new configuration.

| Area | Entry points |
| --- | --- |
| Acquisition and plotting | [app.js](app.js), [ui.js](ui.js) |
| Device selection and transport | [spectrometer.js](spectrometer.js), [usb4000.js](usb4000.js), [jaz.js](jaz.js), [ocean-obp.js](ocean-obp.js), [usb-recovery.js](usb-recovery.js) |
| Optical analysis | [calibration.js](calibration.js), [spectroscopy.js](spectroscopy.js), [colorimetry.js](colorimetry.js) |
| Storage and export | [datasets.js](datasets.js), [dataset-ui.js](dataset-ui.js) |
