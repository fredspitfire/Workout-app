# HTTPS for the coach with Tailscale (free)

Gives the coach a private HTTPS address like `https://coach.<tailnet>.ts.net`,
reachable at home and away from any device signed in to your Tailscale account.
HTTPS is what Chrome needs before the coach can talk to a Bluetooth heart-rate
strap (Web Bluetooth), and it lets the coach install as a proper app.

Cost: free (Tailscale Personal plan: up to 10 Services). Researched 2026-11-30.

## A. Tailscale account (web, login.tailscale.com)

1. Sign up (free), e.g. with Google.
2. **DNS** page: turn on **MagicDNS**, then under **HTTPS Certificates** click
   **Enable HTTPS**. It warns that certificate names are public: the name
   `coach` will show in public certificate logs (the tailnet name is random).
3. **Access controls**: add a tag owner, so the Home Assistant machine can be
   tagged (Services need a tagged host). Inside the policy file:

   ```json
   "tagOwners": { "tag:homeassistant": ["autogroup:admin"] }
   ```

   Leave the rest of the default policy alone; it already lets your devices
   reach everything.
4. **Services** page: define a new service named `coach`, port 443.

## B. Home Assistant

5. Settings → Add-ons → Add-on Store → **Tailscale** → Install → Start →
   **Open Web UI** → sign in to the same Tailscale account.
6. Add-on **Configuration** tab:

   ```yaml
   advertise_tags:
     - tag:homeassistant
   services:
     - name: svc:coach
       target: http://127.0.0.1:3000
       protocol: https
       port: 443
   ```

   Optional precaution: `accept_dns: false` (HA doesn't need Tailscale's DNS).
   Save, restart the add-on.
7. Tailscale **Services** page: approve the Home Assistant machine as the host
   for `coach`. The page shows the final address.

## C. Phone

8. Install **Tailscale** from the Play Store, sign in with the same account,
   turn it on.
9. Recommended: battery usage **Unrestricted** for Tailscale; optionally make it
   an always-on VPN (Settings → Network → VPN → gear). Android runs one VPN at
   a time. If the address won't load in Chrome, check Chrome's
   **Use secure DNS** setting.

## D. The coach (Claude does this part)

10. Tell Claude the address. The coach gets changed to accept saves from both
    the HTTPS address and the home address (today it accepts exactly one, set
    by the add-on's `origin` option), then deployed.
11. Open the HTTPS address in Chrome → menu → **Install app**. The old
    home-screen shortcut can go.

The Wahoo connection is unaffected.

## Not verified yet

- The exact address format (expected `https://coach.<tailnet>.ts.net`).
- Whether step 7's host approval is automatic or needs a click.

## Sources

- Tailscale add-on docs: https://github.com/hassio-addons/app-tailscale
- Tailscale Services: https://tailscale.com/docs/features/tailscale-services
- Services GA (Feb 2026): https://tailscale.com/blog/services-ga
- Enabling HTTPS: https://tailscale.com/kb/1153/enabling-https
- Pricing (Personal): https://tailscale.com/pricing?plan=personal
