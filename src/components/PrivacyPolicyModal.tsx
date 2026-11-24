import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { Language } from '../types/farm';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  isOpen,
  onClose,
  lang,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-policy-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#E4EAE0] bg-white p-6 text-[#182414] shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-[#E4EAE0] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EEF7E4] text-[#3C6A22]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 id="privacy-policy-title" className="font-display text-lg font-bold text-[#182414] sm:text-xl">
                {lang === 'sw'
                  ? 'Sera ya Faragha & Hakimiliki'
                  : 'Privacy Policy & Copyright'}
              </h2>
              <p className="text-xs text-[#586852]">
                Shamba Smart · Farmers Hope · DBTTC Dodoma
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'sw' ? 'Funga' : 'Close'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E4EAE0] text-[#586852] hover:bg-[#F5F7F3] hover:text-[#182414]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-[#3B4B36]">
          <section className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-4">
            <h3 className="font-display text-sm font-bold text-[#182414]">
              {lang === 'sw'
                ? '1. Hakimiliki na Umiliki (Copyright)'
                : '1. Copyright & Publication Rights'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#495943]">
              {lang === 'sw'
                ? '© 2026 Robinson R Mbise. Haki zote zimehifadhiwa. Hakimiliki zote za mfumo huu wa Shamba Smart, muundo wake, na maudhui ya Farmers Hope ni mali ya Robinson R Mbise, ambaye ni Mchapishaji (Publisher) na Mwanzilishi Mwenza (Co-Founder) wa Farmers Hope.'
                : '© 2026 Robinson R Mbise. All Rights Reserved. All copyrights to the Shamba Smart platform, software architecture, and Farmers Hope content belong to Robinson R Mbise, Publisher and Co-Founder of Farmers Hope.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-sm font-bold text-[#182414]">
              {lang === 'sw'
                ? '2. Matumizi ya Taarifa za Mtumiaji Kuboresha AI'
                : '2. Use of User Data to Improve AI & User Experience'}
            </h3>
            <p className="text-xs leading-relaxed text-[#495943]">
              {lang === 'sw'
                ? 'Taarifa za shamba unazoweka—ikiwemo vipimo vya udongo (unyevu, pH, EC, NPK), maswali kwa Daktari AI, picha za uchunguzi wa mazao, na historia ya matumizi—zinaweza kutumika kuboresha uwezo wa akili bandia (Daktari AI) na kuboresha ubora wa huduma kwa wakulima.'
                : 'Information you provide—including soil telemetry readings (moisture, pH, EC, NPK), agronomy questions sent to Daktari AI, crop diagnostic images, and app interactions—may be used to improve AI accuracy and enhance the overall farmer user experience.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-sm font-bold text-[#182414]">
              {lang === 'sw'
                ? '3. Ulinzi wa Taarifa Binafsi na Mawasiliano'
                : '3. Personal Data Protection & Privacy'}
            </h3>
            <p className="text-xs leading-relaxed text-[#495943]">
              {lang === 'sw'
                ? 'Nenosiri linahifadhiwa kwa usimbaji salama kwenye seva, na taarifa zako binafsi haziuzwi kwa wahusika wengine. Namba za simu zinaonyeshwa kwa kifupi pale ambapo faragha inahitajika. Unaweza kusasisha wasifu au picha yako ya wasifu wakati wowote.'
                : 'Account passwords are securely hashed on the server, and personal contact information is never sold to unauthorized third parties. Phone numbers are masked where appropriate for privacy, and you can update your biography or profile photo at any time.'}
            </p>
          </section>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4EAE0] pt-4">
          <p className="text-xs font-medium text-[#586852]">
            © 2026 Robinson R Mbise · Publisher & Co-Founder, Farmers Hope
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#82C841] px-5 py-2.5 text-xs font-bold text-[#13200D] hover:bg-[#72B634] min-h-[42px]"
          >
            {lang === 'sw' ? 'Nimeelewa & Funga' : 'Acknowledge & Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
