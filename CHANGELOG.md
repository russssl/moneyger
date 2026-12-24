# V0.6.1 - Link recurring items when editing

## Improvements
- "Pays a recurring item" is now also there when you edit a transaction, so you can link a payment you already saved.

# V0.6.0 - Pay recurring items early

## New
- Paid a bill before its due date? Pick it under "Pays a recurring item" when you add the expense, and it counts as paid.
- This window: what changed in each release, opened after an update or from the version number in the menu.
- Self-hosting: set `DISABLE_SIGNUP=true` to stop new people from registering.

## Improvements
- An automatic recurring item with a start date in the past now begins at its next date instead of adding the old payments.
- Wallet balances leave out transactions dated in the future until their day comes.

## Bugfixes
- The app no longer freezes when many things are saved at the same moment.
- On phones, the add transaction window no longer jumps up when the keyboard opens.
- Wallet and category lists show all their options again.
- The forecast and the net worth chart handle transactions dated in the future correctly.
- Wallet colors and the recurring list no longer disappear after saving something.
- The wallet form scrolls on phones, and a savings goal can be removed.
- Typing in a list inside the add transaction window no longer switches it to another type.
- Pages stay fast when the exchange rate service is down.
- Importing a file no longer hides a wallet that shares its name with a deleted one, or adds everything twice on a second import.

# V0.5.2 - Cleaner recurring list

## Improvements
- Recurring payments are laid out more clearly: the next date as a small calendar tile, the wallet as a coloured dot, and the amount with how often it repeats.

## Bugfixes
- If you started using the app partway through a month, the statistics page no longer says you spent more than you earned for that month.

# V0.5.1 - Better amount fields

## Improvements
- Amount fields now fill in the cents when you leave them (7 becomes 7.00), accept a comma as the decimal point, and clean up pasted amounts like "$1,234.50".

## Bugfixes
- No-spend days, weekends and the week after payday on the statistics page now count only from when you started using the app.

# V0.5.0 - Smarter forecast and statistics

## Improvements
- The forecast now spots bills that repeat every month or week, even if you never set them up as recurring.
- Big one-off purchases like a trip or a repair no longer throw off the forecast.
- The forecast range is checked against how your past forecasts actually turned out, so the chance of running out is realistic, including in your first months.
- Balance corrections now count as spending in the forecast.
- Wishlist and Safe to spend now look at your wallets together, so they're less pessimistic, and money you move to savings by hand is counted.
- The forecast loads faster.
- Statistics: a new "Where it went" with a chart by category, no-spend days, weekends vs weekdays, the week after payday, and more colour.

## Bugfixes
- A new wallet in an older account no longer gets a forecast that's too optimistic.
- A recurring payment you already paid by hand no longer gets counted twice.
- Recurring transfers between wallets are no longer counted twice in the receiving wallet.

# V0.4.2 - Login and install fixes

## Bugfixes
- Logging in on a phone no longer clears the form and sends you back to the login page.
- The screenshots in the install dialog now load.

# V0.4.1 - Better install experience

## New
- Install the app from Settings, with a hint for iPhone.
- Shortcuts for Add transfer, Timeline and Wishlist on the app icon.
- A "new version available" message when the app has been updated while you had it open.

## Improvements
- Richer install dialog with screenshots, and a themed icon on Android.

# V0.4.0 - Wishlist reordering, budget shares

## New
- Drag to reorder the wishlist. Items you can buy now show how much you'd have left after.
- Budgets show what share of your spending each category takes, and there's a list of your biggest categories.
- Recurring items with "Amount changes" suggest a new amount when your payments drift away from it.

## Improvements
- Wishlist items say plainly whether you can buy them now, and the months are easier to read.
- Smaller Docker image.

## Bugfixes
- The add transaction window doesn't jump when description suggestions appear.

# V0.3.2 - Recurring items with changing amounts

## New
- **Recurring items with changing amounts:** a new option for things like rent or utilities. The forecast uses your recent confirmed amounts and shows a wider range instead of a single exact figure.

# V0.3.1 - Faster update notice

## Improvements
- "Update available" notice now appears within about 5 minutes of a new release, without slowing down the app.

## Bugfixes
- A failed or rate-limited update check no longer hides an update that was already found.

# V0.3.0 - Overdraft warning, flexible recurring, cleaner deletes

## New
- **Overdraft warning:** if an expense or transfer would take a wallet below zero, you get a warning with the resulting balance. You can still choose "Save anyway".
- **Flexible recurring payments:** a new option lets a recurring item be confirmed up to 3 days early or late.
- **Negative balances stand out:** wallets below zero show in red, and the balance bar lists which ones are overdrawn.

## Improvements
- Cleaner money formatting.
- Simpler forecast tooltip and a better budget history layout.
- One consistent confirmation for every delete (undo removed).

## Bugfixes
- Deleting or editing something now updates all other screens right away.

# V0.2.3 - Passkey fix

## Bugfixes
- Passkeys work again when the app is reached on more than one address.

# V0.2.2 - Security fixes

## Bugfixes
- Security fixes.

# V0.2.1 - Version and update notice

## New
- The menu shows the version you're running and tells you when an update is available.

## Improvements
- `ALLOWED_ORIGINS` now lists every address the app is reached on.

# V0.2.0 - Edit recurring items

## New
- Recurring items can be edited.

## Improvements
- The Docker image is now based on Alpine.

# V0.1.1 - Slimmer Docker image

## Improvements
- Smaller Docker image, without unnecessary dependencies.

# V0.1.0 - First release

The first release of Moneyger.
