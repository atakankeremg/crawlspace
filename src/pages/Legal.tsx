import { TriangleAlert } from 'lucide-react';
import { SAFETY_DISCLAIMER } from '../lib/report-text';
import { paths } from '../lib/router';
import { Link, PageHead } from '../ui/primitives';

const UPDATED = '29 November 2026';

/**
 * Plain-language privacy notice and terms for the public demo. Kept short on
 * purpose: what is stored, where, who processes it, and how to delete it.
 */
export function Legal({ standalone = false }: { standalone?: boolean }) {
  return (
    <div className={standalone ? 'content' : undefined} style={standalone ? { maxWidth: 820 } : undefined}>
      <PageHead
        title="Privacy & terms"
        sub={`Last updated ${UPDATED}. Crawlspace is a demo built for the Google #BuildHybridAI hackathon.`}
        crumbs={
          standalone ? (
            <Link to={paths.today}>Back to Crawlspace</Link>
          ) : undefined
        }
      />
      <div className="stack legal">
        <p className="notice warn">
          <TriangleAlert aria-hidden="true" />
          <span>
            <strong>Use fictional data only.</strong> This is a public demo. Please do not enter real customers’ names, addresses, phone numbers or signatures.
          </span>
        </p>

        <section className="card">
          <h2>Not a safety device</h2>
          <p>{SAFETY_DISCLAIMER}</p>
          <p className="muted small">
            The safety check flags common hazard wording in your note so it is not forgotten in the report. It can miss hazards that are described differently, and an AI model can make mistakes. You
            remain responsible for the work, the report and any safety decision.
          </p>
        </section>

        <section className="card">
          <h2>What is stored, and where</h2>
          <ul>
            <li>
              <strong>Jobs and settings</strong> (notes, reports, customer details you enter, photo thumbnails, signatures, the data log) are stored in your own private space in Google Cloud Firestore
              (United States), readable only by your account, and cached in this browser so the app works offline.
            </li>
            <li>
              <strong>Your account</strong>: a guest account is an anonymous ID. If you sign in with Google, Firebase Authentication receives your name, email address and profile photo.
            </li>
            <li>
              <strong>In this browser</strong>: your preferences, the offline cache and the app files. There are no advertising or analytics cookies and no tracking.
            </li>
          </ul>
        </section>

        <section className="card">
          <h2>How AI processes your data</h2>
          <ul>
            <li>
              <strong>On your device</strong>: speech recognition and, when your browser has Gemini Nano, the report and nameplate reading. Nothing leaves the device for these steps.
            </li>
            <li>
              <strong>In the cloud</strong>: the customer update, and the report or nameplate when your device has no on-device model, are sent to Google’s Gemini API through Firebase AI Logic.
              Customer identity in text is replaced with placeholders first. Photos and voice recordings cannot be redacted; they are only sent when needed and every call is listed in{' '}
              <Link to={paths.privacy}>Privacy &amp; AI</Link>.
            </li>
            <li>
              This demo runs on Firebase’s no-cost plan, so cloud requests use the Gemini API’s unpaid tier. Under its terms, Google may use prompts and responses to improve its products, and human
              reviewers may read them. Another reason to use fictional data only. Choose <strong>On-device only</strong> in Settings to keep everything off cloud models.
            </li>
          </ul>
        </section>

        <section className="card">
          <h2>Bot protection</h2>
          <p>
            The app uses reCAPTCHA Enterprise (Firebase App Check) to stop abuse of the AI service. Google’s{' '}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
              Privacy Policy
            </a>{' '}
            and{' '}
            <a href="https://policies.google.com/terms" target="_blank" rel="noreferrer">
              Terms of Service
            </a>{' '}
            apply to it.
          </p>
        </section>

        <section className="card">
          <h2>Keeping and deleting your data</h2>
          <p>
            Data is kept until you delete it. In <Link to={`${paths.settings}#data`}>Settings → Your data</Link> you can export every job, delete all jobs, or delete everything (jobs, settings and the
            account) and sign out. Demo data may be removed after the hackathon judging period ends.
          </p>
        </section>

        <section className="card">
          <h2>Terms</h2>
          <ul>
            <li>The demo is provided as is, without warranty, for evaluation. It may be changed or taken offline at any time.</li>
            <li>Don’t misuse it: no unlawful content, no attempts to break or overload the service.</li>
            <li>
              The source code is licensed under the Apache License 2.0. Third-party components are listed in{' '}
              <a href="/third-party-licenses.md" target="_blank" rel="noreferrer">
                third-party licences
              </a>
              . Google, Gemini, Firebase and Chrome are trademarks of Google LLC; Crawlspace is not affiliated with or endorsed by Google.
            </li>
            <li>
              Questions or deletion requests: open an issue on the{' '}
              <a href="https://github.com/atakankeremg/crawlspace/issues" target="_blank" rel="noreferrer">
                project’s GitHub repository
              </a>
              .
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
