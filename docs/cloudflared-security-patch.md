# Temporary internally built cloudflared

## December 16 Go and x/net update

The image gate on pull request 52 reported seven HIGH findings in the tunnel binary
(Go 1.27.3 and x/net v0.62.0) and five in the Postgres image's gosu (Go 1.27.3):
CVE-2026-97044, CVE-2026-97047, CVE-2026-97048, CVE-2026-97049 and CVE-2026-97053.
Candidate `2026.10.2-operix.5` is built with Go 1.27.5 and x/net v0.64.0, which requires
newer x/crypto, x/sys, x/term and x/text; `go get` also moved x/sync. The upstream source
commit, compress and go-jose patches are unchanged, and the lock, go.sum and module-graph
comparisons remain enforced. A local amd64 build passed the smoke test, the four upstream
suites and the unchanged HIGH/CRITICAL scan.

## December 13 stabilization candidate

The approved publication attempt for `7722ea3` was blocked by the fresh image
gate: the tunnel binary embeds compress v1.18.7, affected by
[CVE-2026-116591 / GHSA-fpmh-frq8-7rj8](https://github.com/klauspost/compress/security/advisories/GHSA-fpmh-frq8-7rj8).
The advisory fixes the zstd decoder panic in v1.20.2. Candidate
`2026.10.2-operix.4` changes only the existing compress patch to v1.20.2; the
upstream source commit, Go toolchain, go-jose and x/net patches stay unchanged.
Module checksums were obtained with the pinned Go toolchain and sum database.
The Docker build retains its upstream lock and selected-module-graph comparisons.
Candidate build, smoke, all four upstream suites (after an ICMP socket failure
on the initial attempt), and the unchanged HIGH/CRITICAL scan passed. Exact local
identity and evidence scope are in
`deploy/docker/cloudflared/stabilization-20261213.json`. The historical validation file below does not describe this new candidate.
Publication of the changed source and deployment require their separate approvals.

## Historical baseline

Operix temporarily builds `2026.10.2-operix.2` from official Cloudflare source because
the official 2026.10.1 and 2026.10.2 binaries embed `github.com/klauspost/compress`
v1.18.0 (CVE-2026-63209) and `github.com/go-jose/go-jose/v4` v4.1.4 (CVE-2026-116587,
published 2026-10-27), both of which fail the HIGH/CRITICAL image gate. This is an
internally built connector, not an official Cloudflare release or a fork of cloudflared.

## Provenance and dependency scope

- Official origin: https://github.com/cloudflare/cloudflared.git
- Release: https://github.com/cloudflare/cloudflared/releases/tag/2026.10.2
- Annotated tag object: `47cb4bc932a37b22dce0d14237e64322ad84686c`.
- Peeled source commit: `002a5ccaf75a4e612bfa451063c1d82a2d13336b`.
- Commit archive SHA-256: `91eb08b2924e92303a12ca7848be4c01d62b3ec701895bbd2caf5507d07b6c15`.
- The tag is unsigned. Verification uses the official HTTPS Git origin, matching
  release/tag/commit identity and the recorded archive hash; it is not a signature
  attestation by Cloudflare. Builds fetch the commit archive with `ADD --checksum`.
- Only two modules change, each with its two checksum entries added: `compress`
  v1.18.0 to v1.18.7 (`operix.1`), and `go-jose/v4` v4.1.4 to v4.1.6 (`operix.2`,
  the version upstream master now requires; it adds no dependencies).
  All other requirements, replacements and selected module versions remain upstream.
  The Docker build checks both lockfile differences and the complete selected module
  graph, failing on any additional change. Historical upstream go.sum entries are
  retained; they do not imply that an older version is linked into the binary.
- Reviewed locks and module checksums: `deploy/docker/cloudflared/`. Downloads use
  `proxy.golang.org` with `sum.golang.org` verification; `go mod verify` must pass.
  The final binary's Go build metadata must report compress v1.18.7 and go-jose v4.1.6.

Pinned build inputs are in `deploy/docker/tunnel.Dockerfile`:

| Input | Immutable index digest |
| --- | --- |
| Dockerfile frontend 1.7 | `sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e` |
| Official Go 1.27.3 bookworm | `sha256:972b4110ba0f47539a975c31e52c64765e1ff19f2d74469ae4a595c6676e80a5` |
| Distroless static Debian 13 nonroot | `sha256:18f4cc26c9ffa7f20a359298be7deadac5c607c8e03a02b8119f1a5fc2f82c99` |

Go toolchain auto-download is disabled. The build uses CGO=0, readonly modules,
trimmed source paths, no VCS injection, an empty linker build ID and a fixed source
commit timestamp. It preserves upstream's container metrics setting. The runtime
keeps the standard CA bundle, upstream license, numeric UID/GID 65532, no shell or
package manager, and `--no-autoupdate`. Both linux/amd64 and linux/arm64 are supported.
Source/build provenance is included under `/usr/share/cloudflared/`.

## Validation and reproduction

```sh
docker build -f deploy/docker/tunnel.Dockerfile --target tunnel -t local/operix-tunnel:test .
docker build -f deploy/docker/tunnel.Dockerfile --target tunnel-tests -t local/operix-tunnel-tests:test .
docker run --rm --network none --cap-drop=ALL --security-opt=no-new-privileges:true \
  --sysctl 'net.ipv4.ping_group_range=0 0' local/operix-tunnel-tests:test
python deploy/tests/tunnel_smoke.py --image local/operix-tunnel:test
python -m unittest discover -s deploy/tests -v
docker save local/operix-tunnel:test -o image.tar
docker run --rm -v "$PWD/image.tar:/scan/image.tar:ro" aquasec/trivy:0.61.1 image \
  --input /scan/image.tar --scanners vuln --severity HIGH,CRITICAL --exit-code 1
```

The isolated test container's ping-group sysctl enables the upstream ICMP tests;
BuildKit RUN sandboxes disallow those sockets. This patch excludes no tests, adds no capabilities
are added, and no host or runtime sysctl is changed. The selected upstream suites
cover config, ingress (including ICMP), CLI utilities and validation.

The smoke test checks non-root execution, version reporting, valid and invalid
ingress configurations, route selection and invalid token-file rejection. Optional
`--quick` performs a real anonymous Quick Tunnel roundtrip to a disposable origin
that serves only a random nonce. It uses no production token, account or DNS zone,
publishes no host port, and removes its uniquely named containers/network on exit.
CI runs offline smoke tests; it does not create public tunnels.

For byte-identical OCI artifacts, normalize exporter timestamps and exclude variable
BuildKit attestations (not vulnerability scans) from this reproducibility comparison:

```sh
docker buildx build -f deploy/docker/tunnel.Dockerfile --target tunnel \
  --platform linux/amd64 --provenance=false \
  --output type=oci,dest=tunnel.oci.tar,rewrite-timestamp=true .
```

Repeat with `--no-cache-filter builder` and compare the manifest digest in the OCI
index. Ordinary CI release builds retain their default BuildKit provenance behavior;
their registry digest may differ from the normalized local artifact.

The `operix.2` go-jose patch was checked against the upstream archive with the same
lockfile comparisons the Dockerfile runs, and a Trivy HIGH/CRITICAL scan of the patched
module set reports no findings; the image build, Go suites and image scan run in CI.
The record below is for `operix.1`.

Local validation passed for all five release image builds and scans: each has zero
HIGH/CRITICAL findings with Trivy 0.61.1, and the tunnel's Go binary was scanned.
CVE-2026-63209 is absent. The normalized linux/amd64 OCI manifest is
`sha256:2859d521d8add08ac288950ba2d90082aaaaf9ed639fec5eedab6e88c07f029a`, identical
after an uncached builder rebuild. ARM64 build/emulated version, all four selected
upstream Go suites, the offline and real Quick Tunnel smoke checks, eight deployment
contracts, the existing application-image smoke suite, actionlint and ShellCheck pass.
The compact record is `deploy/docker/cloudflared/validation.json`; raw local reports
are in ignored `tmp/operix-compress-review/patched-scans/`. These results do not claim
that lower-severity findings are absent or that a registry deployment was performed.

## Security limits and return to upstream

Operix now owns this connector's build, patch review and retesting. There is no claim
of Cloudflare binary signature or official binary support for this internal build.
Pinned images prevent silent updates, so maintainers must deliberately refresh them
for future fixes and rerun every gate. Trivy's vendor-severity fallback and Alpine
EOL-list warnings are retained; lower severities are outside the configured gate.

The GitHub scan commands, HIGH/CRITICAL threshold and exit-code behavior are unchanged.
No CVE ignore, VEX exclusion, suppression or scanner downgrade is added. Release tags
remain commit/run/attempt-specific. IAM, CloudFormation and staging switches are unchanged.

When Cloudflare publishes a patched official image:

1. Verify its official tag, immutable digest and embedded compress and go-jose versions
   (at least v1.18.7 and v4.1.6); do not infer remediation solely from the release number.
2. Restore the official binary-copy source stage with a digest-pinned image, retaining
   a pinned non-root runtime and certificate trust. Remove the internal Go build/locks,
   internal version label and source-build-only tests in the same reviewed change.
3. Run both architecture checks, offline/optional Quick Tunnel tests, deployment
   contracts and all five HIGH/CRITICAL scans. Preserve the existing scan gate.
4. Submit a reviewed PR. Publishing or deploying still requires the existing controls;
   this patch does not authorize AWS, DNS or server changes.
