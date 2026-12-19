# Third-Party Notices — inventory template

This file must be completed using actual repository and release artifacts before public or commercial distribution. It is not an assertion that the current dependencies have been audited.

Third-party components are not relicensed solely by the Vértice project license. Applicable attribution, copyright, license text, patent and source-code obligations must be preserved.

## Inventory

| Component / asset | Exact version or commit | Origin | SPDX / terms | Copyright / notices | Where shipped | AGPL route compatibility | Commercial route compatibility |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [component] | [version] | [URL] | [license] | [required text/file] | [desktop/web/server/etc.] | [verified/pending] | [verified/pending] |

## Release verification checklist

- Review root and workspace manifests, lockfile and transitive dependencies.
- Review bundled runtimes, executables, native libraries, codecs, Docker image layers, copied assets, forks, snippets, fonts, icons, installers and build artifacts.
- Locate actual upstream license files for each exact version; do not rely solely on registry metadata.
- For permissive components, include the required notices and license texts.
- For reciprocal or otherwise restricted components, assess whether their terms permit each proposed distribution and hosted use; seek separate permission, replace or isolate as legally appropriate.
- Review source-code provision or written offer requirements for applicable binary distributions and preserve necessary notices and build materials.
- Include the final notices and relevant license texts in installers, applications and containers, as required.
- Generate and retain a versioned SBOM and legal review record.

### Candidate items to check if present

Electron and the Chromium/Node runtime it bundles; React/Vite; WebRTC/native bindings; mediasoup or other SFU; FFmpeg and codec configuration; TURN server deployment or bundled software; bot dependencies; VPN implementations; Docker base images; fonts, icons, logos and images.

None of these candidates is confirmed to be present or compatible in the current Vértice repository.
