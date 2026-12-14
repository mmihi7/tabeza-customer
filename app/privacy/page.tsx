'use client';

const h1: React.CSSProperties = {
  fontFamily: "'Montserrat', sans-serif",
  fontSize: '2.5rem',
  fontWeight: 600,
  color: 'var(--cream)',
  marginBottom: 24,
};
const h2: React.CSSProperties = {
  fontFamily: 'Montserrat, sans-serif',
  fontSize: '1.25rem',
  fontWeight: 700,
  color: 'var(--cream)',
  marginTop: 24,
  marginBottom: 12,
};
const h3: React.CSSProperties = {
  fontFamily: 'Montserrat, sans-serif',
  fontSize: '1rem',
  fontWeight: 700,
  color: 'var(--cream)',
  marginTop: 14,
  marginBottom: 6,
};
const p: React.CSSProperties = {
  color: 'var(--cream2)',
  marginBottom: 16,
  fontFamily: 'Montserrat, sans-serif',
};
const muted: React.CSSProperties = { color: 'var(--muted)', marginBottom: 16, fontFamily: 'Montserrat, sans-serif' };
const ul: React.CSSProperties = {
  listStyle: 'disc',
  paddingLeft: 24,
  color: 'var(--cream2)',
  marginBottom: 16,
  fontFamily: 'Montserrat, sans-serif',
};

export default function PrivacyPage() {
  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--ink)', padding: '24px' }}>
      <div style={{ maxWidth: '768px', margin: '0 auto', background: 'var(--ink2)', border: '1px solid var(--border)', borderRadius: 16, padding: 32 }}>
        <h1 style={h1}>Privacy Policy</h1>

        <div>
          <p style={muted}>Last updated: 14 December 2026</p>

          <p style={p}>
            Tabeza is a Kenyan technology company. This policy explains what personal data we collect when you use
            the Tabeza customer app (open a tab, order, pay, receive reminders) and when a venue you visit uses Tabeza
            Docket to capture printed receipts. We handle personal data in line with the Kenya Data Protection Act, 2019.
          </p>

          <h2 style={h2}>1. Who is responsible for your data</h2>
          <p style={p}>
            Tabeza is the data controller for your Tabeza account and app activity. For the sale, service and
            payment you receive in a venue, the venue is an independent controller (or joint controller with Tabeza
            where it uses our tools to manage your tab). Venues that use Docket to capture receipts are responsible for
            notifying their own customers that receipts are captured and for any consent that applies at the venue.
          </p>

          <h2 style={h2}>2. Personal data we collect</h2>

          <h3 style={h3}>Account and profile</h3>
          <ul style={ul}>
            <li>Email address and password (stored hashed by our authentication provider)</li>
            <li>First name; optionally last name and mobile number (mobile is used for M-Pesa) </li>
            <li>Your display choice for a tab — your name, a nickname, or &ldquo;Anonymous&rdquo;</li>
            <li>Consent choices you record for us (agreed / skipped / withdrawn)</li>
          </ul>

          <h3 style={h3}>Tab, order and payment data</h3>
          <ul style={ul}>
            <li>Tab details: venue, tab number, identity/display name, status, notes, opened/closed times</li>
            <li>Orders: items, quantities, prices and status (placed / confirmed / cancelled)</li>
            <li>Payments and balances: amount, method (cash, card or M-Pesa), transaction reference, and the
              phone number you choose to pay with</li>
            <li>Messages you send to venue staff through the app and staff acknowledgements</li>
            <li>Loyalty and visit information: visit count and spend tier used to show your price</li>
            <li>Venues you save or favourite</li>
          </ul>

          <h3 style={h3}>Device, security and notifications</h3>
          <ul style={ul}>
            <li>Device and owner identifiers and a browser/device fingerprint, used to keep one tab per visit and
              to detect abuse or suspicious activity</li>
            <li>IP address and approximate location when a venue enables location checks</li>
            <li>If you enable notifications: your web-push subscription (push endpoint and keys), stored against
              your device so we can deliver alerts</li>
            <li>Local storage/session storage on your device (tab session, cart, preferences)</li>
          </ul>

          <h3 style={h3}>Printed receipts captured by Docket</h3>
          <p style={p}>
            Some venues use Tabeza Docket, an agent installed next to the till that reads the venue&rsquo;s POS print
            stream to itemise bills and reconcile them against tabs. Docket captures every receipt printed at that
            venue while it is running — including receipts of customers who do not use Tabeza or have no tab.
            A captured receipt can contain the venue name, items, prices, totals, receipt number, date and any name
            printed on it. Captured receipts are shown to venue staff so they can attach them to a tab; unmatched
            receipts are deleted at the venue&rsquo;s end of day or within 24 hours.
          </p>

          <h2 style={h2}>3. How we use your data and our legal bases</h2>
          <ul style={ul}>
            <li><strong>To provide the service</strong> — opening your tab, showing the menu at your price,
              processing orders and payments, sending reminders and notifications. Legal basis: performance of a
              contract with you and the venue.</li>
            <li><strong>To prevent fraud and abuse</strong> — device matching, one-tab-per-visit checks, suspicious
              activity detection, security logs. Legal basis: legitimate interests.</li>
            <li><strong>Loyalty</strong> — calculating your badge, visit count and price. Legal basis: performance
              of the service and, where required, your consent.</li>
            <li><strong>Receipt reconciliation</strong> — showing captured receipts to venue staff and attaching
              them to tabs. Legal basis: legitimate interests of the venue and Tabeza in reconciling bills; the
              venue is responsible for its own customer notice.</li>
            <li><strong>Service improvement and receipt-layout learning</strong> — see section 4. Legal basis:
              legitimate interests in making receipt capture accurate; where the law requires consent, the venue
              obtains it.</li>
            <li><strong>Legal obligations</strong> — keeping records required by law, responding to lawful requests.</li>
          </ul>
          <p style={p}>
            We do <strong>not</strong> sell your personal data, and we do not use your order history for
            third-party advertising.
          </p>

          <h2 style={h2}>4. Receipt capture and automated layout learning</h2>
          <p style={p}>
            When Docket cannot read a venue&rsquo;s receipt layout, the receipt text (extracted from a PDF receipt or
            read from plain text) may be sent to a third-party large-language-model provider,{' '}
            <strong>Moonshot AI (Kimi)</strong>, which is located outside Kenya. Moonshot returns a parsing template
            that tells Docket how to read that layout. Receipt text sent this way does not include your Tabeza
            account details, but it can contain a receipt&rsquo;s items, totals and any name printed on the receipt.
            Raw receipt samples are stored in our template library (restricted to our servers) to build shared
            parsing templates; the library keeps a capped number of samples per format until the template is
            retired. Templates describe layout rules, not customer records.
          </p>
          <p style={p}>
            This processing involves a transfer of personal data outside Kenya. We rely on appropriate safeguards
            under the Data Protection Act and only send receipt text — never account credentials or full customer
            profiles.
          </p>

          <h2 style={h2}>5. Who we share data with</h2>
          <ul style={ul}>
            <li><strong>The venue you are visiting</strong> — your tab, orders, name/display choice and payment
              status, so staff can serve you.</li>
            <li><strong>Service providers (subprocessors)</strong>:
              <ul style={{ ...ul, marginTop: 6, marginBottom: 6 }}>
                <li>Supabase — database, authentication and file storage</li>
                <li>Vercel — application hosting</li>
                <li>Moonshot AI (Kimi) — receipt text parsing and layout-template generation (outside Kenya)</li>
                <li>Resend — transactional email delivery</li>
                <li>Safaricom M-Pesa — payment processing</li>
              </ul>
            </li>
            <li><strong>Professional advisers, auditors, or authorities</strong> where required by law or to
              protect our rights.</li>
          </ul>
          <p style={p}>
            We require processors to keep data confidential and secure and to process it only on our instructions.
          </p>

          <h2 style={h2}>6. How long we keep data</h2>
          <p style={p}>
            We keep personal data only as long as needed for the purposes above:
          </p>
          <ul style={ul}>
            <li><strong>Tab and order data</strong> — for the duration of your visit and the tab lifecycle; open
              tabs with a zero balance are cleared at the venue&rsquo;s end of day, and tabs/orders required for
              dispute or accounting records may be kept for as long as the law requires.</li>
            <li><strong>Unmatched printed receipts</strong> — deleted at the venue&rsquo;s end of day, or by our
              hourly cleanup once they are older than 24 hours.</li>
            <li><strong>Raw receipt bytes</strong> — held locally on the venue&rsquo;s Docket device for up to 30
              days (for re-parsing), then deleted.</li>
            <li><strong>Receipt learning samples</strong> — raw receipt text used to generate a layout template is
              kept (up to 25 samples per format) until the template is retired.</li>
            <li><strong>Account, profile and consent records</strong> — while your account is active; consent
              records are kept to evidence your choices.</li>
            <li><strong>Push subscriptions</strong> — until you turn notifications off or the subscription
              expires.</li>
            <li><strong>Security and operational logs</strong> — for a limited period for security and
              troubleshooting.</li>
          </ul>

          <h2 style={h2}>7. Security</h2>
          <ul style={ul}>
            <li>Data is stored in a managed database with row-level access controls; our public client key
              cannot read personal, payment or staff tables — those are reachable only through our server-side
              APIs with verified access.</li>
            <li>All traffic is encrypted in transit (HTTPS).</li>
            <li>Access to production data is restricted to authorised Tabeza personnel and service roles.</li>
            <li>Payment card details are not stored by Tabeza; payments are handled by the venue or Safaricom
              M-Pesa.</li>
            <li>We keep an incident-response process and will notify you and the Office of the Data Protection
              Commissioner as required by law if a breach affects you.</li>
          </ul>

          <h2 style={h2}>8. Your rights</h2>
          <p style={p}>Under the Data Protection Act, 2019 you have the right to:</p>
          <ul style={ul}>
            <li>request access to the personal data we hold about you;</li>
            <li>ask us to correct inaccurate or incomplete data;</li>
            <li>ask us to delete data that we no longer need or that was processed unlawfully;</li>
            <li>object to processing based on legitimate interests, or ask us to restrict it;</li>
            <li>receive your data in a portable format;</li>
            <li>withdraw consent at any time where processing is based on consent;</li>
            <li>complain to the Office of the Data Protection Commissioner (ODPC), Kenya.</li>
          </ul>
          <p style={p}>
            To exercise any of these rights, email us at <strong>support@tabeza.co.ke</strong>. We may need to
            verify your identity before acting. You can also complain to the ODPC at{' '}
            <strong>www.odpc.go.ke</strong>.
          </p>

          <h2 style={h2}>9. Cookies and local storage</h2>
          <p style={p}>
            We use browser local/session storage to keep you signed in, remember your current tab and cart, and
            remember preferences such as notification settings. We do not use third-party advertising cookies.
          </p>

          <h2 style={h2}>10. Children</h2>
          <p style={p}>
            Tabeza is intended for adults aged 18 and over (or the age of majority in your jurisdiction). We do not
            knowingly collect data from children. If you believe a child has used the service, contact us and we
            will delete the data.
          </p>

          <h2 style={h2}>11. Changes to this policy</h2>
          <p style={p}>
            We may update this policy as the service changes. We will post the new version here and update the
            &ldquo;Last updated&rdquo; date; material changes will be notified in the app or by email where
            appropriate.
          </p>

          <h2 style={h2}>12. Contact</h2>
          <p style={p}>
            Privacy questions or requests: <strong>support@tabeza.co.ke</strong><br />
            General support: <strong>support@tabeza.co.ke</strong>
          </p>
        </div>

        <button
          onClick={() => window.close()}
          style={{
            marginTop: 32,
            width: '100%',
            background: 'var(--amber)',
            color: 'var(--ink)',
            padding: '12px 24px',
            borderRadius: 8,
            fontFamily: 'Montserrat, sans-serif',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none'
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
