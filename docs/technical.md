# Ocean Lab technical reference

[Project overview](../README.md) · [Illustrated guide](https://sidereumcorpus.github.io/Ocean-lab/docs/guide.html) · [Hardware audit](../AUDIT.md)

## USB4000 readout and processing

Factory wavelengths load automatically before capture is enabled. USB4000 electric dark correction is always on; no checkbox setup is needed.

Normal trigger mode is set at connection. Supported exposure times are
3800–65535000 µs in 10 µs increments. Shorter shutter-mode exposures are
not implemented. Status readback verifies each integration-time command.

The full USB wire readout contains **3840 uint16 samples**. To match
OceanView's factory export, new captures return the **first 3648 readout
samples**, `raw.slice(0,3648)`, and wavelengths `P(0)` through `P(3647)`.
This includes the initial dummy/black region; it is not a physical-active-only
crop. The USB4000 manufacturer's physical active region starts at raw index
21, but OceanView's exported pixel convention starts at zero. Cropping that
prefix caused the observed 21-sample displacement. The 1.5.1 wavelength-only
fix did not fix sample numbering; 1.5.2 fixes both together.
Optical black remains `raw.slice(5,18)` and is extracted before windowing.
Old saved captures keep their original data and processing metadata. Recreate
alignment profiles for the changed factory grid; signatures prevent automatic
reuse of profiles from an incompatible grid.

High-speed USB reads the first 2048 bytes on IN endpoint 6, the remaining
5632 bytes on IN endpoint 2, then consumes and checks the 0x69 synchronization
byte. Full-speed status selects all 7680 bytes plus sync on IN endpoint 2.
Commands and EEPROM replies use OUT endpoint 1 and IN endpoint 1. A bad sync
clears host buffers, attempts USB reset to flush device FIFOs, and closes the
session; reconnect is required. Reset failure is followed by close, never an
unbounded drain read or automatic command retry.

EEPROM slot 0 provides serial text; slots 1–4 provide ASCII wavelength
coefficients. Reads validate command/slot echoes, handle 17- or 18-byte short
replies, remove nulls, and reject partial/nonfinite coefficient parses.
`getFactoryCalibration()` additionally reads stray light (5) and eight
nonlinearity coefficients (6–13), without implicitly applying them.
The driver never writes EEPROM or firmware.

Slot 17 stores binary autonulling information. Its saturation uint16 is at
**full response bytes 6–7**, little endian, not the first two data bytes.
Active counts are scaled by 65535/level, rounded to uint16 and clamped at
65535; an unprogrammed zero level uses unity gain. The raw 3840-sample frame
and black samples remain accessible as `lastRawSpectrum` and
`opticalDarkPixels`. New saved captures retain saturation level, readout start
and normalized optical-black mean in JSON and CSV processing metadata.

In **Acquire → Dark, reference & spectroscopy**, capture dark with the source
blocked and a light reference without the sample. Select Absorbance or %T.
Derived views and always-on USB4000 optical-black subtraction are session-only;
archives/exports retain normalized counts and processing metadata. Optical
black subtraction uses floating point so negative noise does not wrap.
Nonpositive dark-corrected sample/reference values and nonfinite results
produce plot gaps, rather than infinities or fabricated epsilon values.
Changing integration time or spectrum mode, connecting, or disconnecting
clears both reference captures. References must match the instrument, channel, source, exposure, spectrum type and readout size.


[USB4000 vendor data sheet](https://spectrecology.com/wp-content/uploads/2020/11/USB4000-Data-Sheet.pdf)

## Hardware scope

Vendor-only selection uses USB VID 0x2457. This does **not** establish protocol
compatibility: not every Ocean instrument uses OBP or this spectrum encoding.
USB4000 PID 0x1022 selects its dedicated legacy driver. Other legacy-protocol
Flame/USB-family variants are not supported by merely selecting them.

The OBP STS profile uses:
- Corrected uint16 spectrum: 0x00101000
- Raw uint16 spectrum: 0x00101100
- Set integration time: 0x00110010
- Wavelength coefficient count: 0x00180100
- Indexed float32 wavelength coefficient: 0x00180101

These spectrum command labels intentionally follow the STS manual, correcting
the reversed labels in the original brief. Advanced settings allow command and
endpoint overrides; changing commands cannot add support for float32 spectra,
model-specific metadata or a different protocol.

[STS vendor data sheet](https://oceanoptics.jp/technical/oem_datasheet_STS.pdf)

Use a full, contiguous, unbinned detector readout. Pixel count is inferred from
a full spectrum, and wavelength polynomial indices start at zero. Partial spectra,
binning, streaming, external triggering and multi-scan modes need model-specific
handling. Firmware enforces integration-time limits.

USB descriptors do not identify application protocols. The first suitable interface
is selected; ambiguous IN/OUT endpoint lists require explicit endpoint numbers
in advanced settings. Provide endpoint **numbers**, not addresses such as 0x81.

## OBP driver behavior

- Little-endian framing: 44-byte header, optional external payload, 20-byte footer.
- Up to 16 bytes use the immediate-data area.
- ACK request is bit 2 (0x0004); query requests do not generate extra ACKs.
- Reassembles responses across transfers, including frames larger than 8192 bytes.
- Validates magic, length, error flags and request correlation.
- Checksum type 0 only; other types are rejected rather than silently ignored.
- Complete transactions are serialized to prevent response mixing.
- Errors and timeouts close the session. Reconnect and explicitly restore settings;
  commands are never automatically retried.
- The timeout extends for a single integration; adjust the minimum for longer
  device operations. WebUSB supplies no transfer AbortSignal, so timeout recovery
  closes the USB device.


## Jaz USB support

Leave the profile on **Auto** and select the Jaz (`2457:2000`). Factory
wavelengths load automatically and electric-dark subtraction stays on. Windows
requires WinUSB bound to the Jaz, just as for USB4000. Help now lists both IDs.

For a multi-spectrometer Jaz stack, choose **Device settings → Jaz channel**
before connecting (zero-based, default 0). The driver queries spectrometer count
with C0, rejects empty stacks/out-of-range channels, and selects C1/channel before
reading module serial/calibration. One channel per connection is supported;
disconnect to change it. The count is not a count of unrelated lamp/battery
modules. Module serial and channel are retained in saved data; calibration grid
signatures and dark/reference state distinguish channels. No simultaneous
multi-channel acquisition or Ethernet support is implemented.

Jaz uses legacy EP1 OUT commands and EP1 IN EEPROM replies. Spectrum command 09
reads exactly **4096 bytes / 2048 uint16 LE pixels on EP2**, at both high and full
speed. There is **no sync byte**, no USB4000 split onto EP6, no USB4000 FE status
query and no OBP framing. Wavelengths use EEPROM slots 1–4 at original pixel
indices 0–2047. Slot 17 reply offsets 6–7 supply saturation scaling; zero uses
unity gain. Optical black uses raw indices 2–23, matching SeaBreeze JAZ.
Jaz ASCII replies terminate at the first null; later garbage is ignored.

Integration changes are cached by Jaz's processor and take effect at the next
spectrum request; no ACK or undocumented status read is expected. A known
100000 µs exposure is established on connection. The OEM clock has four
significant digits and at best 10 µs resolution. Ocean Lab rejects values that
cannot be represented: 10 µs steps below 100000; 100 µs below 1000000; 1000 µs
below 10000000; and 10000 µs thereafter. The supported representable range is
1000–65530000 µs. No lamp, strobe, EEPROM or firmware writes are performed.

Factory loading, capture/live, datasets, CSV/JSON backup, dark/reference views
and wavelength alignment are integrated. Stored intensity arrays remain scaled
counts; electric-dark/absorbance/transmittance views remain session processing.
Jaz support is verified using mocked USB transports; compare the selected module
against OceanView before relying on physical measurements.

Sources: [Jaz OEM data sheet 013-RD000-000-05-201109, USB pp.14–23](https://www.rktech.hu/dokumentaciok/OceanOptics/Spectrometers/Jaz%20OEM%20Data%20Sheet.pdf)
and [SeaBreeze JAZ configuration](https://python-seabreeze.readthedocs.io/en/latest/_modules/seabreeze/pyseabreeze/devices.html).

### Jaz startup troubleshooting (1.6.1)

Jaz must finish booting to its menu before USB acquisition. The driver now retries
only a valid zero-valued C0 module-count reply, up to 20 queries separated by
500 ms, under the transaction deadline. It reports startup progress in Session
activity and reports the actual decimal/hex byte on failure. Unexpected bytes
and extra reply data fail immediately rather than being guessed or ignored.
Disconnect cancels the startup delay. No channel/EEPROM/spectrum command is sent
unless a valid nonzero count has been received.

If zero persists, restart Jaz, allowing 10–15 seconds off before powering it on,
wait for the menu, and reconnect. Additional stack modules can require the
approved Jaz external supply. A zero count is not proof that the module is
broken, nor does retrying guarantee recovery. See the vendor's troubleshooting
section: https://www.oceanoptics.com/wp-content/uploads/2024/12/Jaz-Installation-and-Operation-Instructions.pdf

### Jaz C0 response framing (1.6.2)

A field screenshot showed startup returning byte C0 (192) while the Jaz was
already at its menu. That byte equals the request command; it is not a valid
module count. The parser now accepts either [count] or [C0, count], including
an echo and data delivered by separate USB transfers. The latter is a
compatibility hypothesis supported by the observed prefix, not a confirmed
complete capture of this unit's firmware response. After C0, the driver waits
at most 2 seconds for a count; an echo alone fails with an explicit diagnostic,
closes the session and issues no channel/acquisition commands. Extra bytes,
repeated echoes and counts outside 0–15 are rejected. Valid zero counts still
use the bounded boot retry path. This does not bypass module discovery.

The on-device stack position (e.g. Module #2) is not automatically the zero-based
USB spectrometer channel. Module serial numbers are read from EEPROM; no serial
or firmware values from photographs are hard-coded into the driver.

## USB dropout recovery (1.7.0)

After an unexpected physical USB disconnect, Ocean Lab preserves the last frame
and existing datasets, stops live/recording, and clears dark/reference captures.
It debounces for 750 ms, queries already-authorized attached devices and tries to
open a fresh driver session for the same VID/PID/USB serial. Duplicate serials
are ambiguous and are not chosen automatically. Without a USB serial, only the
same USBDevice object can be retried; a new object requires Connect USB.

Recovery never invokes the permission chooser or resumes acquisition/recording.
It restores the selected Jaz channel and last successfully configured integration
time, verifies module serial identity, reloads factory wavelengths and uses the
factory axis. Custom alignment is not silently re-enabled. The prior captured
frame keeps its original data/axis. Take new dark/reference spectra before
absorbance/transmittance measurements and explicitly restart capture/live.

Reconnect attempts are serialized with UI work and limited to three fresh driver
sessions per recovery run. The app polls briefly for reattachment; a matching
USB connect event can restart waiting recovery. Retry USB retries the remembered
device/settings without a chooser. Disconnect cancels recovery; choosing demo
or another instrument forgets the target. A failed startup can also be retried
with Retry USB. Protocol errors are logged, not ignored, and the failed USB
transaction is never replayed inside an uncertain session.

Software cannot repair a loose plug/socket. Try a snug cable and strain relief;
if moving the socket disconnects multiple known-good cables, have the connector
inspected. Do not rely on reconnection to make a mechanically unstable setup
suitable for unattended acquisition. This recovery flow has mock tests; physical
contact-bounce testing and browser/device identity behavior need validation on
real hardware.


## Graceful manual disconnect (1.7.1)

The normal Disconnect button first stops scheduling acquisitions and cancels
recovery. It blocks new/queued driver operations, waits for the already-running
USB response to finish, explicitly releases the claimed interface, then closes
USB. For Jaz that includes all 4096 spectral bytes; for USB4000 it includes the
trailing 0x69 sync byte. This fixes our prior host-side race that could abort Jaz
while its firmware was transmitting. Whether that race caused a particular
unit's lockup still requires a hardware check.

The wait is bounded by the configured transaction timeout or integration time
plus 5 seconds, whichever is greater. Interface release is separately bounded.
Force disconnect appears during the wait and closes immediately. Timeouts,
physical removal and transport errors can still require forced teardown; the UI
warns that the device may need a restart. Last-frame data and datasets are kept.

The public disconnect() method remains immediate for fatal-error handling.
Application-initiated normal teardown uses disconnectGracefully(). The Jaz OEM
USB command table specifies no eject command and marks 04 Set Shutdown Mode as
ignored. We do not send guessed shutdown, lamp or reset commands on normal exit.


## Wavelength alignment

Peak fitting uses three-point parabolic interpolation around a selected local maximum. Saturated, flat and search-boundary peaks are rejected. This is
an offset-only alignment: one line does not determine wavelength scale or
curvature. Multiple known lines would be required for polynomial recalibration.
Displayed fractional digits do not establish measurement accuracy.

Profiles are stored locally and tied to serial number, hardware/demo source,
instrument protocol, readout size and SHA-256 signature of the factory grid.
An instrument with no serial can preview an offset but cannot save/apply a
persistent profile. After reconnecting, load factory wavelengths (or capture a
reference), then choose a matching saved profile explicitly. Profiles are not
silently enabled at connection. Demo profiles can never align hardware data.

A newly captured spectrum stores a full snapshot of its active calibration,
along with the untouched factory wavelength grid and the aligned wavelength
array. Dataset and individual CSV exports carry calibration ID/name, offset,
reference wavelength, peak pixel and factory wavelength; JSON backups preserve
the full profile snapshot. Importing a dataset does not install or activate
its calibration profiles. Existing version-1 dataset backups still load.

## Estimated light color

### Calculation and interpretation

- Integrate the full measured spectrum over its overlap with **360–830 nm**, using
  the CIE 1931 2° XYZ color-matching functions. Actual wavelength spacing is used,
  with linear interpolation and exact product integration between CIE/detector
  sample knots. Ascending and descending monotonic axes are supported.
- Use intensity counts independently of the current absorbance/transmittance plot.
  Apply saved optical-dark subtraction where available, then clamp negative noise
  to zero. Do not multiply by an illuminant: this estimates the detected light's
  color, rather than a sample's reflectance under a specified light source.
- Normalize XYZ by the largest positive linear-sRGB channel. This preserves
  chromaticity while choosing a relative display brightness; changes in exposure
  alone do not represent changes in perceived brightness. These are **uncalibrated
  detector-count estimates**, not absolute radiometric or colorimetric measurements.
- **RGBA** uses gamma-encoded sRGB, RGB channels 0–255 and alpha fixed at 1.
  Out-of-gamut linear channels are clipped for display and explicitly flagged.
- **CIELAB** uses the normalized, unclipped XYZ and a **D65 2° white point**
  (x=0.3127, y=0.3290). It is not CSS's D50 Lab. **HSL** uses the displayed sRGB
  estimate, in degrees and percent. For out-of-gamut colors Lab retains the spectral
  color estimate while RGBA/HSL describe its clipped display approximation.
- Missing/invalid wavelength calibration or no visible wavelength overlap reports
  color unavailable. A spectrum with no positive visible signal produces black.
  Partial visible coverage is flagged; missing regions are not extrapolated.

The optional `color` object retains method version, input processing, normalization,
white point, measured wavelength range, partial/gamut flags, XYZ, RGBA, Lab and HSL.
CSV repeats these capture-level fields on each pixel row. Backups without color
metadata remain compatible; imported derived values are recomputed from the
archived spectra for the supported method version.

### Color data attribution

CIE 2019, *Colour-matching functions of CIE 1931 standard colorimetric observer*,
International Commission on Illumination (CIE), Vienna, AT.
[DOI: 10.25039/CIE.DS.xvudnb9b](https://doi.org/10.25039/CIE.DS.xvudnb9b).
The complete 1 nm table is bundled in `data/cie1931.js` under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); numerical values
are unchanged, with the wavelength column made implicit. Original CSV MD5:
`17cca777db64b17170f06f67ce9d3ab7`. sRGB and CIELAB conversions follow the
[W3C CSS Color 4 conversion formulas](https://www.w3.org/TR/css-color-4/#color-conversion-code),
with D65 retained explicitly for this app's Lab values.


