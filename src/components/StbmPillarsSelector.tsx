import { Check, CheckSquare, Square } from 'lucide-react';
import { STBM_PILLARS, type StbmPillarKey } from '../shared/constants';

interface StbmPillarsSelectorProps {
  selected: StbmPillarKey[];
  onChange: (next: StbmPillarKey[]) => void;
  required?: boolean;
  compact?: boolean;
}

export function StbmPillarsSelector({
  selected,
  onChange,
  required = false,
  compact = false,
}: StbmPillarsSelectorProps) {
  const allSelected = selected.length === STBM_PILLARS.length;

  const toggleOne = (key: StbmPillarKey) => {
    if (selected.includes(key)) {
      onChange(selected.filter((k) => k !== key));
    } else {
      const nextSet = new Set<StbmPillarKey>([...selected, key]);
      onChange(STBM_PILLARS.filter((p) => nextSet.has(p.key)).map((p) => p.key));
    }
  };

  const toggleAll = () => {
    if (allSelected) {
      onChange([]);
    } else {
      onChange(STBM_PILLARS.map((p) => p.key));
    }
  };

  return (
    <div className="rounded-xl border border-[#DDE4E0] bg-[#F8FAF9] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-semibold text-[#13201E]">
              Kriteria 5 Pilar STBM {required ? '*' : '(Opsional)'}
            </h4>
            <span
              className={`text-[11px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded-md ${
                selected.length === STBM_PILLARS.length
                  ? 'bg-[#E8F3F1] text-[#0F766E]'
                  : selected.length > 0
                    ? 'bg-white text-[#13201E] border border-[#DDE4E0]'
                    : 'bg-white text-[#657570] border border-[#DDE4E0]'
              }`}
            >
              {selected.length} / {STBM_PILLARS.length} dipilih
            </span>
          </div>
          <p className="text-[11px] text-[#657570] mt-0.5">
            Centang salah satu, beberapa, atau seluruh 5 kriteria yang terpenuhi saat kunjungan rumah.
          </p>
        </div>

        <button
          type="button"
          onClick={toggleAll}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            allSelected
              ? 'bg-[#0F766E] border-[#0F766E] text-white hover:bg-[#0D615B]'
              : 'bg-white border-[#0F766E]/40 text-[#0F766E] hover:bg-[#E8F3F1]'
          }`}
        >
          {allSelected ? (
            <>
              <CheckSquare className="w-3.5 h-3.5" />
              Batal Pilih Semua
            </>
          ) : (
            <>
              <Square className="w-3.5 h-3.5" />
              Pilih Semua 5 Pilar
            </>
          )}
        </button>
      </div>

      <div className={`grid grid-cols-1 ${compact ? 'md:grid-cols-2' : 'lg:grid-cols-2'} gap-2.5`}>
        {STBM_PILLARS.map((pillar) => {
          const checked = selected.includes(pillar.key);
          return (
            <button
              key={pillar.key}
              type="button"
              role="checkbox"
              aria-checked={checked}
              onClick={() => toggleOne(pillar.key)}
              className={`group flex items-start gap-3 text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                checked
                  ? 'bg-white border-[#0F766E] ring-1 ring-[#0F766E]/20'
                  : 'bg-white border-[#DDE4E0] hover:border-[#0F766E]/50 hover:bg-[#F3F6F5]/60'
              }`}
            >
              <span
                className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  checked
                    ? 'bg-[#0F766E] border-[#0F766E] text-white'
                    : 'bg-white border-[#B9C5BF] group-hover:border-[#0F766E]'
                }`}
              >
                {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span
                    className="inline-block w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: pillar.color }}
                  />
                  <span className="text-[11px] font-mono font-semibold text-[#657570]">
                    Pilar {pillar.number}
                  </span>
                </span>
                <span className="block text-xs font-semibold text-[#13201E] mt-0.5 leading-snug">
                  {pillar.label}
                </span>
                {!compact && (
                  <span className="block text-[11px] text-[#657570] mt-0.5 leading-relaxed">
                    {pillar.description}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
