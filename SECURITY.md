# Security and location privacy

## Report privately

If a finding could expose someone’s location, invite link or credentials, use **Security → Report a vulnerability** on GitHub when available. Otherwise, contact the maintainer through a private channel listed on [the maintainer’s GitHub profile](https://github.com/achou67). Use a local test instance and synthetic data to describe the behavior. Include the affected version, impact and steps to observe the problem. Keep live coordinates, member tokens and invite links out of public issues and screenshots.

## How the app handles location

- Anyone who receives a valid invite link can join the room and see recent locations shared with that room. Use one room per group and share its invite with intended participants.
- The room service holds member nicknames, credentials, the latest shared position and time, meetup details, and replies. It refuses room operations after expiry. Local SQLite prunes expired rooms periodically. Hosted Turso cleanup depends on the configured cron job.
- Personal tracks and analysis are stored on the participant’s device. Stopping location sharing stops uploads and clears the server-side position once the client can reach the service. While offline, other members may still see the last shared position until it is cleared or the room expires.
- Browser geolocation is for foreground use. Supported native builds can request background access, subject to platform permissions, connectivity and power settings.

For public self-hosting, serve the app over HTTPS, restrict room-creation and join request rates at your proxy, and keep credentials out of logs and source control. See the storage and deployment notes in the [README](README.md).
