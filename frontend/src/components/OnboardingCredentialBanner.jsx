import React, { useState } from 'react';
import { MailCheck, AlertTriangle, Copy, Check, X } from 'lucide-react';

export default function OnboardingCredentialBanner({ banner, onDismiss }) {
  const [copied, setCopied] = useState(false);

  if (!banner) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(banner.tempPassword || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (banner.emailSent) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 p-4 flex items-start sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <MailCheck className="w-5 h-5 shrink-0 text-emerald-600 mt-0.5 sm:mt-0" />
          <p className="text-xs sm:text-sm font-medium leading-relaxed">
            Onboarding email sent to <span className="font-bold">{banner.email}</span>. The user must check their inbox for their temporary password to sign in and set a new password.
          </p>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 rounded-lg hover:bg-emerald-100 text-emerald-700 cursor-pointer shrink-0"
            aria-label="Dismiss banner"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-950 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Email delivery failed for {banner.email}</span>
        </div>
        <p className="text-xs text-amber-900">
          Share the fallback temporary password below manually with{' '}
          <span className="font-semibold">{banner.fullName || banner.email}</span> so they can sign in and set a new password.
          {banner.emailError ? ` (${banner.emailError})` : ''}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {banner.tempPassword && (
          <>
            <div className="text-right hidden md:block">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                Fallback Password
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 font-mono text-xs font-bold text-slate-900 select-all">
              {banner.tempPassword}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/60 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-800 cursor-pointer"
            aria-label="Dismiss banner"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
