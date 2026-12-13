# Report export setup

## PDF

The PDF option opens the browser print window. Choose **Save as PDF** as the printer/destination. PDF generation stays in the browser.

Word and PDF export choices are shown at the final step of the guided report builder, after Sources & appendices.

## Paid Word export

The Word option costs **200 XAF** by MTN Mobile Money to **672 828 084**, recipient **VIVIAN MANYI TANYI**. Students submit the payment transaction reference; no report content is sent at this stage. An administrator must verify the transfer and approve it at `http://localhost/report_builder/admin.php`.

After approval, the student's browser sends report text and any attached screenshots to `payment.php` to create the DOCX. The endpoint processes the content for that request and does not save it to the payment database. Payment references and review states are stored in `storage/payments.sqlite` and removed after 90 days when the service is next used. `storage/.htaccess` denies direct web access to that directory.

### Create the administrator login

1. Start Apache and MySQL in XAMPP. Open the platform through localhost, not a `file://` URL.
2. Visit `http://localhost/ALL%20ASSETS/InfinityFree-Upload/admin-setup.html` from the same computer. The CEO creates the first admin account using a chosen name, email, and password. There is no default admin password. This setup is restricted to localhost and permanently closes after the first admin account is created.
3. Sign in at `admin.html` or `developer.html` with that email and password. The CEO can create regular student accounts and issue up to two single-use invitations for additional administrators, for a maximum of three admins total. Invitations expire after seven days; invitees choose their own email and password at `admin-register.html`.
4. If you previously added `PLATFORM_ADMIN_USERNAME` or `PLATFORM_ADMIN_PASSWORD_HASH` `SetEnv` lines to `C:\xampp\apache\conf\httpd.conf`, remove those obsolete lines and restart Apache. The platform no longer reads them.
5. To review a Word export payment, check the submitted reference in the MTN account and approve only transfers for the stated amount that have actually arrived.

### Creating platform accounts

The authenticated admin dashboard can create regular student accounts. It cannot grant an admin role through that form, and public self-registration continues to create student accounts only.

The CEO admin can issue up to two single-use admin invitations, for a maximum of three admin accounts including the CEO. Each invitation expires after seven days and is stored as a hash; the raw code is shown only when it is created. Invitees register their own name, email and password at `admin-register.html`. There is no email delivery configured, so share each code directly with its intended recipient and keep it private. After an invitation is redeemed, that admin signs in at `admin.html` with their email and password.

Admin-created regular accounts require an initial password. Share it with the account holder through a private channel.

Use HTTPS when hosting the site outside the local computer. Keep PHP's `pdo_sqlite` and `Phar` extensions enabled, and make sure Apache can write to the `storage` directory. Back up payment records only if required by the business; do not back up generated report files or uploaded report content.

This manual flow does not connect to MTN automatically. The administrator's approval is the payment check. A transaction reference alone is not proof of payment.

## RHIBMS-EATRY-PORTAL

The main landing page (`index.html`) links to the separate All Systems hub (`systems.html`) and the platform navigation guide (`platform-guide.html`). All Systems links to the HND Report Builder, `RHIBMS-EATRY-PORTAL` (`restaurant.html`), and the class-notification portal. The restaurant screen and styles are in separate HTML, CSS and JavaScript files; `restaurant.php` provides its API only. The manager can sign in, publish the daily meals and availability, and record the quantity sold for each meal by date. Daily revenue is calculated from each meal's whole-number XAF price. Menu items, announcements, and sales records are stored in `storage/restaurant.sqlite`, alongside the existing payment database; `storage/.htaccess` denies direct web access to these files.

Payment review remains in `admin.html`, `admin.css`, and `admin.js`; `/admin.php` redirects to it. The separate developer feedback dashboard is in `developer.html` and `developer.js`, sharing the administrator session and `admin.css`. `admin-api.php` handles authenticated payment review and feedback status updates. Public feedback is collected by `feedback.html` and `feedback.js`, then validated and stored by `feedback-api.php` in `storage/feedback.sqlite`. The feedback database is protected by `storage/.htaccess`; only an authenticated dashboard session can read or update submissions. The HND report builder remains in `report-builder.html` with its existing `styles.css` and `app.js`.

The main landing page links to the feedback form and the developer dashboard. All standard platform page headers share the same Home, All Systems, About, Platform Guide, Feedback, and Developer Dashboard navigation, plus the display-theme toggle. Feedback can include a rating, category, message, and optional reply email. Do not ask users to include passwords or sensitive personal information.

Configure a strong `SCHOOL_RESTAURANT_ADMIN_PASSWORD` environment variable in Apache. Do not put it in a PHP, HTML, or JavaScript file. The restaurant portal requires PHP with `pdo_sqlite` enabled and write access to `storage`. Prices used for sales totals must be whole-number XAF amounts (for example `500` or `1,000 XAF`); meals with other price formats remain publishable but cannot be used to calculate sales until corrected.

Students and lecturers can open the restaurant portal and opt in to browser notifications. The page checks for updates every 30 seconds and displays a browser notification only while the portal is open. It does not deliver background push notifications when the page is closed; that requires HTTPS, a service worker, and configured Web Push/VAPID credentials.

## RHIBMSCARE-Notification Portal

The All Systems hub links to the separate `notification.html` portal. This portal is only for class timetable review and browser reminders; it does not create study plans or collect daily activities and chores. Students can upload searchable PDF or `.docx` timetable documents only. Each timetable needs a table with one class per row and a header row containing `day`, `start_time`, `course_name`, and `lecturer`; `end_time`, `course_code`, and `room` are optional. PDFs must contain selectable text and use clear table columns (or `|`-separated cells); scanned image-only PDFs and legacy `.doc` files are not supported.

The notification portal uses the shared `timetable.php` parser for the upload request and discards the original file. Its parsed notification timetable is stored only in the student's browser under a notification-specific key. Word parsing requires PHP Phar and SimpleXML. PDF parsing uses the Composer dependency in `composer.json`; run `composer install` in the project root and deploy `composer.lock` and the resulting `vendor` directory. Composer requires PHP's ZIP extension or an installed `unzip`/`7z` utility during installation. Do not store timetable files or generated student information on the server.

Class reminders are five-minute-before reminders. The portal does not send one at or after the scheduled start time. Students must opt in to browser notifications and keep the portal open; delivery uses the device's local time zone. WhatsApp and SMS were not selected because the requested option was free browser notifications; the portal does not send messages through those services.

## RHIBMSCARE Study Plan Portal

The All Systems hub links to a separate `study-plan.html` portal with its own `study-plan.css` and `study-plan.js`. Students independently upload a searchable PDF or `.docx` timetable using the same `day`, `start_time`, `course_name`, and `lecturer` header format. The shared `timetable.php` parser processes each upload for that request and discards the original file; the study timetable is saved locally in the browser under a different key from the notification portal's timetable.

Students can add recurring weekly activities and house chores by title, days, and start/end times. The timetable and routine remain in this browser. The planner generates one 60-minute study session per class meeting in available slots between 07:00 and 21:00, avoiding classes, saved activities, and other study sessions. Changing or removing a routine item regenerates the plan. If a class has no `end_time`, the planner assumes it lasts 60 minutes for conflict checks. Meetings with no available slot are reported as unscheduled. The generated plan is not sent to the server.
