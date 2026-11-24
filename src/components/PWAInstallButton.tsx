import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/farm';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'hero' | 'surface';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'surface',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonStyle =
    variant === 'hero'
      ? 'border border-white/25 bg-white/15 text-white hover:bg-white/25 backdrop-blur-md'
      : 'border border-[#DCE4D7] bg-white text-[#182414] hover:border-[#82C841]';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${buttonStyle}`}
      >
        <Download className="w-3.5 h-3.5 text-[#82C841]" />
        <span>{lang === 'sw' ? 'Sakinisha' : 'Install'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${buttonStyle}`}
        >
          <Share className="w-3.5 h-3.5 text-[#82C841]" />
          <span>{lang === 'sw' ? 'Weka Simuni' : 'Add to Home'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl border border-[#E4EAE0] bg-white p-6 text-[#182414] shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#182414]">
                  {lang === 'sw' ? 'Weka Shamba Smart Kwenye iPhone/iPad' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 text-[#586852] hover:text-[#182414]"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#586852] list-decimal list-inside">
                <li>
                  {lang === 'sw'
                    ? 'Bonyeza kitufe cha Share kwenye kivinjari cha Safari.'
                    : 'Tap the Share icon in the Safari toolbar.'}
                </li>
                <li>
                  {lang === 'sw'
                    ? 'Shuka chini kisha chagua "Add to Home Screen".'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-full bg-[#82C841] py-2.5 text-sm font-semibold text-[#13200D] hover:bg-[#72B634] transition-colors"
              >
                {lang === 'sw' ? 'Sawa' : 'Done'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
