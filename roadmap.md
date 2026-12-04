# Current work

- [x] Fix only the ten selected security findings; verify the selected rules are absent from a fresh scan.
- [x] Keep quiz answer publication, public competition galleries, voting totals, suggestions, registrations, and push-token enrollment working through restricted data paths.
- [x] Clearly label donation recovery as assigned amount minus collected amount in the ledger, household list, and PDF.
- [x] Preserve archive protections and use the authorized household deletion function; active household, donation, linked-participant, and archived-payment guard paths were verified with temporary records or existing archived data.
- [x] Route print/PDF features through the shared output helper; one generated A4 PDF was visually checked for Marathi, logo, and table rendering.
- [x] Keep camera requests contextual, notifications explicit, and microphone permission unused.
- [x] Derive program status from the full Asia/Kolkata schedule; add/edit date and time and status changes were exercised in admin and reflected on the public page.
- [x] Run the complete automated test suite and TypeScript check.
- [x] Confirm public program layout does not overflow at the current 393px mobile viewport.
- [ ] Manually verify every existing print/PDF button and Android PDF share/save/viewer behavior on target devices.
- [ ] Manually verify camera/notification permission states and real FCM foreground, background, closed-app, tap, and token-refresh behavior on the registered Android device.