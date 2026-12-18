# Integrated mobile screens — 13 November 2026

Captured from the Android development app with signed-in disposable Caller and Host accounts, a local API, and the approved disposable sandbox services. The screenshots show the running app and its current account data; no screenshot was fabricated. The floating gear in some images is the Expo development overlay.

This is a screen gallery, not proof that every end-to-end workflow passes. Empty states are labeled below. Use the 29 images linked in this index; other captures in the folder were not selected for the gallery.

## Sign-in and Caller onboarding

| Screen                          | Screenshot                                  |
| ------------------------------- | ------------------------------------------- |
| Phone sign-in                   | [Open](./caller-login.png)                  |
| OTP entry (empty, before entry) | [Open](./caller-otp.png)                    |
| Gender                          | [Open](./caller-onboarding-gender.png)      |
| Nickname                        | [Open](./caller-onboarding-nickname.png)    |
| Birth year                      | [Open](./caller-onboarding-birth-year.png)  |
| Avatar selection                | [Open](./caller-onboarding-avatar.png)      |
| Language                        | [Open](./caller-onboarding-language.png)    |
| Conversation topics             | [Open](./caller-onboarding-tags.png)        |
| Permissions                     | [Open](./caller-onboarding-permissions.png) |

## Caller

| Module / screen         | Screenshot                           | Captured state                                  |
| ----------------------- | ------------------------------------ | ----------------------------------------------- |
| Home and Host discovery | [Open](./caller-home-empty.png)      | ₹15 welcome balance; no Host online             |
| Wallet / add money      | [Open](./caller-wallet.png)          | ₹20–₹10,000 amount options; checkout not opened |
| Wallet transactions     | [Open](./caller-wallet-history.png)  | Posted ₹15 welcome credit                       |
| Recents / call history  | [Open](./caller-recents.png)         | New account, no completed calls                 |
| Profile                 | [Open](./caller-profile.png)         | Signed-in account and avatar                    |
| Edit profile / avatars  | [Open](./caller-profile-edit.png)    | Avatar selection                                |
| Change language         | [Open](./caller-language.png)        | Language choices                                |
| Support ticket form     | [Open](./caller-support.png)         | New ticket, no submission                       |
| Support ticket history  | [Open](./caller-support-history.png) | No tickets for this account                     |

## Host

| Module / screen             | Screenshot                              | Captured state                                          |
| --------------------------- | --------------------------------------- | ------------------------------------------------------- |
| Dashboard                   | [Open](./host-dashboard.png)            | Approved Host, offline                                  |
| Recent calls / call history | [Open](./host-call-history.png)         | No completed calls for this account                     |
| Profile                     | [Open](./host-profile.png)              | Approved Host and pending bank method                   |
| Edit profile / avatars      | [Open](./host-profile-edit.png)         | Avatar choices and profile fields                       |
| Edit profile / details      | [Open](./host-profile-payout-edit.png)  | Lower profile fields                                    |
| Bank and UPI settings       | [Open](./host-profile-bank-methods.png) | Saved bank pending verification                         |
| Add bank account            | [Open](./host-bank-add.png)             | Empty form; no bank submitted in this capture           |
| Earnings                    | [Open](./host-earnings.png)             | Existing sandbox account balance and withdrawal history |
| Withdrawal                  | [Open](./host-withdrawal.png)           | Amount selection; no withdrawal submitted               |
| Withdrawal methods          | [Open](./host-withdrawal-methods.png)   | UPI entry and saved bank choice                         |
| Settings                    | [Open](./host-account-settings.png)     | Account settings                                        |

## States not captured in this run

- A populated Host discovery card and Host detail screen.
- Ringing, incoming, active, and completed voice call screens.
- Populated Caller and Host call details, feedback, and Report caller screens.
- A completed support ticket or admin resolution screen.
- Razorpay checkout or a completed payment. No payment was initiated for a screenshot.

The Host status request failed while preparing the two-device live flow, and the backend logged an invalid or expired account session for signaling. These screenshots do not establish that the live call flow works. A fresh signed-in Host session and a completed sandbox call are needed to capture the remaining states.
