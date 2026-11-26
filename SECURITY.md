# Security policy

This app keeps family wish lists and draw results in Firestore, protected by the rules in
[`firestore.rules`](firestore.rules). If you find a way around them, for example reading
someone else's draw result or changing data you shouldn't, please report it privately.

Use GitHub's **Security → Report a vulnerability** form on this repository. Please don't open a
public issue for security problems. You can expect a reply within a few days.

Known, accepted limitations (no server code on the Firebase free plan) are listed in the README
under "Data and security model".
