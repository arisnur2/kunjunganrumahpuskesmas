import {
  Activity,
  BookOpen,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderKanban,
  Link2,
  Map as MapIcon,
  Megaphone,
} from 'lucide-react';
import {
  isSafeExternalUrl,
  type CustomMenuIconKey,
  type CustomMenuItem,
} from '../shared/constants';

export function renderCustomMenuIcon(icon: CustomMenuIconKey, className = 'w-4 h-4 shrink-0') {
  switch (icon) {
    case 'book':
      return <BookOpen className={className} />;
    case 'megaphone':
      return <Megaphone className={className} />;
    case 'link':
      return <Link2 className={className} />;
    case 'clipboard':
      return <ClipboardList className={className} />;
    case 'folder':
      return <FolderKanban className={className} />;
    case 'activity':
      return <Activity className={className} />;
    case 'map':
      return <MapIcon className={className} />;
    default:
      return <FileText className={className} />;
  }
}

interface CustomMenuPageViewProps {
  menu: CustomMenuItem;
}

export function CustomMenuPageView({ menu }: CustomMenuPageViewProps) {
  const safeUrl = menu.target && isSafeExternalUrl(menu.target) ? menu.target : null;
  const paragraphs = (menu.content || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="max-w-4xl space-y-5">
      <div className="bg-white border border-[#DDE4E0] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EFF3F1]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#E8F3F1] text-[#0F766E] flex items-center justify-center shrink-0">
              {renderCustomMenuIcon(menu.icon, 'w-5 h-5')}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#0F766E]">Menu Tambahan Admin</p>
              <h2 className="font-display text-xl font-semibold text-[#13201E] mt-0.5 break-words">
                {menu.label}
              </h2>
            </div>
          </div>

          {safeUrl && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0B5D57] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>Buka Tautan</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="mt-6 space-y-4 text-sm text-[#32433F] leading-relaxed">
          {paragraphs.length === 0 ? (
            <p className="text-xs text-[#657570] py-6 text-center bg-[#F8FAF9] rounded-xl border border-dashed border-[#DDE4E0]">
              Konten halaman ini belum diisi. Admin dapat melengkapinya melalui Panel Admin → Menu Lain.
            </p>
          ) : (
            paragraphs.map((block, idx) => {
              const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
              const isList = lines.length > 0 && lines.every((l) => /^[-•*]\s+/.test(l));
              if (isList) {
                return (
                  <ul key={idx} className="list-disc pl-5 space-y-1.5">
                    {lines.map((line, li) => (
                      <li key={li}>{line.replace(/^[-•*]\s+/, '')}</li>
                    ))}
                  </ul>
                );
              }
              return (
                <p key={idx} className="whitespace-pre-line">
                  {block}
                </p>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
