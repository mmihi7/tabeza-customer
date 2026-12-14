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

export default function TermsPage() {
  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--ink)', padding: '24px' }}>
      <div style={{ maxWidth: '768px', margin: '0 auto', background: 'var(--ink2)', border: '1px solid var(--border)', borderRadius: 16, padding: 32 }}>
        <h1 style={h1}>Terms of Use</h1>

        <div>
          <p style={muted}>Last updated: 14 December 2026</p>

          <h2 style={h2}>1. Acceptance and eligibility</h2>
          <p style={p}>
            These Terms govern your use of the Tabeza customer app and website at app.tabeza.co.ke. By opening a
            tab or using the service you agree to these Terms and to our Privacy Policy. You must be at least 18
            years old (or the age of majority where you live) to use Tabeza.
          </p>

          <h2 style={h2}>2. What Tabeza is</h2>
          <p style={p}>
            Tabeza provides software that lets you open a digital tab at a participating bar or restaurant, browse
            its menu, place orders, message staff, pay the venue and receive reminders. The food, drinks and service
            are supplied by the venue, not by Tabeza. Tabeza is not a party to the sale between you and the venue.
            Some venues also use Tabeza Docket, an agent beside the till that captures printed receipts to help the
            venue reconcile bills with tabs.
          </p>

          <h2 style={h2}>3. Your account and session</h2>
          <ul style={ul}>
            <li>You need a signed-in Tabeza account to open and manage a tab. Keep your login details safe; you
              are responsible for activity under your account.</li>
            <li>When opening a tab you may choose how to appear to staff: your name, a nickname, or
              &ldquo;Anonymous&rdquo;. Staff at the venue can still see your orders and tab.</li>
            <li>Tell us immediately if you believe someone else has accessed your account.</li>
          </ul>

          <h2 style={h2}>4. Orders, tabs and payment</h2>
          <ul style={ul}>
            <li>Prices, availability and menu items are set by the venue. Your price may include loyalty discounts
              set by the venue based on your visit and spend tier.</li>
            <li>Orders are requests until the venue accepts them. The venue may decline an order or correct
              mistakes.</li>
            <li>You must pay the venue using its accepted payment methods (cash, card or M-Pesa). Tabeza does not
              process or hold your card details. Where M-Pesa is used, payment is processed by Safaricom.</li>
            <li>Your tab is temporary and is for your current visit. Open tabs may be closed at the venue&rsquo;s
              end of day; unpaid balances may be recorded as overdue.</li>
          </ul>

          <h2 style={h2}>5. Electronic receipts and captured receipts</h2>
          <p style={p}>
            Bills printed at a venue using Docket may be captured and shown to venue staff so that a receipt can
            be attached to your tab. Receipt capture applies to every receipt printed at that venue while Docket
            is running, including receipts of customers who do not use Tabeza. A captured receipt is not proof of
            payment by itself and does not replace the receipt the venue gives you; staff decide which tab, if
            any, a receipt belongs to. Venues that use Docket are responsible for notifying their customers about
            receipt capture and for any signage or consent required at the venue. How Tabeza and its processors
            handle receipt text is described in the Privacy Policy.
          </p>

          <h2 style={h2}>6. Acceptable use</h2>
          <p style={p}>You agree not to:</p>
          <ul style={ul}>
            <li>probe, scan, test or attempt to access our systems, APIs or other users&rsquo; data without
              authorisation, or bypass any access control;</li>
            <li>scrape, harvest, copy or resell data or content from the service;</li>
            <li>interfere with the service, launch attacks, or upload malicious code;</li>
            <li>place fraudulent, false or abusive orders, or misuse another person&rsquo;s tab or account;</li>
            <li>use the service in breach of the Computer Misuse and Cybercrimes Act, 2018 or any other law.</li>
          </ul>

          <h2 style={h2}>7. Venue responsibilities</h2>
          <p style={p}>
            Venues are independent businesses. Each venue is responsible for its own products, prices, licences,
            staff, service quality and for its customers&rsquo; data — including giving any notice or obtaining any
            consent required for receipt capture at its premises. Tabeza provides the platform but does not
            supervise or control the venue.
          </p>

          <h2 style={h2}>8. Privacy and data protection</h2>
          <p style={p}>
            Our Privacy Policy explains what personal data we collect, how it is used (including receipt layout
            learning with a third-party processor outside Kenya), who it is shared with, how long it is kept, and
            your rights under the Kenya Data Protection Act, 2019. By using the service you acknowledge that
            processing.
          </p>

          <h2 style={h2}>9. Service availability and changes</h2>
          <p style={p}>
            The service is provided &ldquo;as is&rdquo; and depends on the venue&rsquo;s operating hours, network
            and technical conditions. We may change, suspend or discontinue features (for example maintenance or
            security work). We try to give reasonable notice of material changes that affect you.
          </p>

          <h2 style={h2}>10. Disclaimers and limitation of liability</h2>
          <p style={p}>
            To the maximum extent permitted by law: Tabeza is not liable for the quality of food, drinks or service
            provided by a venue, or for any dispute between you and a venue; and Tabeza is not liable for indirect
            or consequential loss, or for loss caused by events outside our reasonable control. Nothing in these
            Terms limits liability that cannot be limited by law, including for fraud or death or personal injury
            caused by negligence.
          </p>

          <h2 style={h2}>11. Termination and suspension</h2>
          <p style={p}>
            We may suspend or close an account or refuse access where we reasonably believe these Terms have been
            breached, where required by law, or to protect the service, a venue or another user. You may stop using
            Tabeza at any time and ask us to delete your account as described in the Privacy Policy.
          </p>

          <h2 style={h2}>12. Changes to these Terms</h2>
          <p style={p}>
            We may update these Terms. The new version takes effect when posted here with an updated date; where
            the law requires, we will notify you in the app or by email. Continuing to use Tabeza after a change
            means you accept the updated Terms.
          </p>

          <h2 style={h2}>13. Governing law and disputes</h2>
          <p style={p}>
            These Terms are governed by the laws of Kenya. If a dispute arises, please contact us first so we can
            try to resolve it; otherwise the courts of Kenya have jurisdiction.
          </p>

          <h2 style={h2}>14. Contact and security disclosure</h2>
          <p style={p}>
            Questions about these Terms: <strong>support@tabeza.co.ke</strong><br />
            Privacy requests: <strong>privacy@tabeza.co.ke</strong><br />
            Report a security vulnerability responsibly: <strong>security@tabeza.co.ke</strong> — please do not
            test or probe our systems without authorisation; we will acknowledge reports and keep your details
            confidential.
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
