import { Link } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { LegalLayout } from "./legal/LegalLayout";
import { Button } from "@/components/ui/button";
import { SUPPORT_EMAIL, mailto } from "@/lib/contact";
import { Mail, ShieldCheck, AlertTriangle } from "lucide-react";

const AccountDeletionRequest = () => (
  <div className="min-h-screen bg-background">
    <Navbar />
    <LegalLayout title="Request Account Deletion" updated="Last updated: 10 December 2026">
      <p>
        You can request deletion of your Tart account even if you can no longer access the app.
        Use the secure support process below. We will verify that you control the account before
        taking any action.
      </p>

      <h2>How to submit a request</h2>
      <ol>
        <li>Email our support team from the email address registered to your Tart account.</li>
        <li>Use the subject line <strong>Account deletion request</strong>.</li>
        <li>Tell us whether you are requesting deletion of a customer or artist account. Do not send your password, one-time codes, payment credentials, or identity documents unless support provides a verified, secure process and explains why they are necessary.</li>
        <li>We may ask you to complete an account-ownership check before processing the request.</li>
      </ol>

      <Button asChild className="bg-gold text-black hover:bg-gold/90">
        <a href={mailto("Account deletion request", "I request deletion of my Tart account.\n\nRegistered account email:\nAccount type (customer/artist):\n\nI understand Tart will verify account ownership before processing this request.")}>
          <Mail className="mr-2 h-4 w-4" /> Email deletion request
        </a>
      </Button>

      <h2>What happens next</h2>
      <p>
        We will acknowledge your request, verify account ownership, and explain any information
        that must be retained for bookings, payments, disputes, safety reports, or legal obligations.
        We will not ask you to disclose your password or one-time sign-in code.
      </p>
      <p>
        If you can still sign in, you can also start the in-app process from{" "}
        <Link to="/profile" className="text-gold underline">Profile</Link>.
      </p>

      <div className="my-6 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4">
        <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Processing status</p>
        <p>
          Our account-deletion and evidence-retention process is undergoing a safety review.
          Requests will be verified and assessed by support; submitting this form does not
          automatically delete an account. We will not delete records that are subject to an
          active booking, payment dispute, safety report, or legal retention requirement without
          the required review.
        </p>
      </div>

      <h2>Contact</h2>
      <p>For questions, contact <a className="text-gold underline" href={mailto("Account deletion enquiry")}>{SUPPORT_EMAIL}</a>.</p>
    </LegalLayout>
  </div>
);

export default AccountDeletionRequest;
