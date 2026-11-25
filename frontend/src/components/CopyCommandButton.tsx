import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

interface CopyCommandButtonProps {
  command?: string;
  label?: string;
  compact?: boolean;
  className?: string;
}

export const CopyCommandButton: React.FC<CopyCommandButtonProps> = ({
  command = 'lms load qwen/qwen3.8-27b',
  label,
  compact = false,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(command);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = command;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`点击复制命令：${command}`}
      className={`touch-btn inline-flex items-center gap-2 rounded-xl border font-medium transition-colors cursor-pointer ${
        compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[48px] px-4 py-2.5 text-sm'
      } ${
        copied
          ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534]'
          : 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
      } ${className}`}
    >
      {copied ? (
        <>
          <Check className="h-4 w-4 shrink-0 text-[#15803D]" />
          <span>已复制：{command}</span>
        </>
      ) : (
        <>
          <Terminal className="h-4 w-4 shrink-0 text-[#B45309]" />
          <span className="font-mono">{label ?? `复制 ${command}`}</span>
          <Copy className="h-3.5 w-3.5 shrink-0 opacity-75" />
        </>
      )}
    </button>
  );
};
