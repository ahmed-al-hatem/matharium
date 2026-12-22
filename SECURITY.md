# Security policy

## Supported versions

Matharium is a web app that is updated continuously. Only the current version is supported: the one deployed at
https://matharium.ahmadhatem.dev from the `main` branch. Installed copies (PWA) update themselves when they are next
opened online.

## What is in scope

Matharium runs entirely in the browser and has no server, accounts or database. The relevant risks are on the client,
for example:

- script injection (XSS) through a `.mth` file, a share link (`#p=…`), a template, or typed input rendered as LaTeX or
  text on the graph;
- a file or link that makes the app run code, leak data from `localStorage`, or reach the network;
- problems in the service worker or the PWA manifest (for example caching or serving content it should not);
- a dependency vulnerability that is reachable from Matharium's code.

Out of scope: a calculation that is slow or hangs on a deliberately huge input (please open a normal issue), wrong math
answers (normal issue), and reports about third-party sites.

## Reporting a vulnerability

**Please do not open a public issue.** Report it privately through GitHub:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability** and fill in the form.

Include what an attacker could do, the steps or a file/link that shows it, and the browser you used. You can write in
English or Arabic.

The aim is a first reply within 7 days. Once the problem is confirmed, a fix goes out as soon as it is ready,
and you will be credited in the advisory unless you prefer not to be.

<div dir="rtl">

**بالعربية:** لا تنشر الثغرة الأمنية في Issue عام. افتح تبويب **Security** في المستودع واختر **Report a vulnerability**، واشرح ما يمكن للمهاجم فعله مع خطوات أو ملف أو رابط يوضح المشكلة. نسعى للرد خلال 7 أيام.

</div>
