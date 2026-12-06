import React, { useMemo, useState } from 'react';
import { Search, X, Ban, Swords } from 'lucide-react';
import { WEAPON_PRESETS } from '../engine/parts/proceduralWeapons';
import { useCharacterStore, type PartEntry } from '../store/useCharacterStore';

interface PartPickerModalProps {
  slot: string;
  slotLabel: string;
  onClose: () => void;
}

export const PartPickerModal: React.FC<PartPickerModalProps> = ({
  slot,
  slotLabel,
  onClose,
}) => {
  const manifest = useCharacterStore((s) => s.manifest);
  const currentPartId = useCharacterStore((s) => s.project.parts[slot]);
  const setPart = useCharacterStore((s) => s.setPart);

  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string>('all');

  const items: PartEntry[] = useMemo(() => {
    if (slot === 'weapon') {
      return WEAPON_PRESETS.filter((w) => w.id !== 'weapon/none').map((w) => ({
        id: w.id,
        name: w.name,
        displayName: w.name,
        slot: 'weapon',
        file: '',
        tags: ['weapon', 'procedural'],
        verts: 0,
        faces: 0,
      }));
    }
    return manifest?.slots[slot] ?? [];
  }, [manifest, slot]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      for (const t of it.tags ?? []) {
        if (t !== slot) set.add(t);
      }
    }
    return ['all', ...Array.from(set)];
  }, [items, slot]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (activeTag !== 'all' && !(it.tags ?? []).includes(activeTag)) return false;
      if (!q) return true;
      const nameMatch = (it.displayName ?? it.name).toLowerCase().includes(q);
      const tagMatch = (it.tags ?? []).some((t) => t.toLowerCase().includes(q));
      return nameMatch || tagMatch;
    });
  }, [items, activeTag, search]);

  const canClear = slot !== 'torso' && slot !== 'head';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/60 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold tracking-wide text-zinc-100">
              Select <span className="text-amber-400">{slotLabel}</span>
            </h3>
            <p className="text-[11px] text-zinc-500">
              {filtered.length} parts available
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Tag Filters */}
        <div className="space-y-2.5 border-b border-zinc-800/80 bg-zinc-900/30 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              autoFocus
              placeholder={`Search ${slotLabel.toLowerCase()} by name or tag...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {allTags.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {allTags.map((tag) => (
                <button
                  key={tag}
                  onClick={() => setActiveTag(tag)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                    activeTag === tag
                      ? 'bg-amber-500 text-zinc-950'
                      : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Visual Thumbnail Grid */}
        <div className="grid flex-1 grid-cols-3 gap-2.5 overflow-y-auto p-5 sm:grid-cols-4">
          {canClear && (
            <button
              onClick={() => {
                setPart(slot, slot === 'weapon' ? 'weapon/none' : null);
                onClose();
              }}
              className={`flex flex-col items-center justify-center rounded-xl border p-3 text-center transition ${
                !currentPartId || currentPartId === 'weapon/none'
                  ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-900'
              }`}
            >
              <Ban className="mb-2 h-7 w-7 opacity-60" />
              <span className="text-xs font-semibold">None / Empty</span>
            </button>
          )}

          {filtered.map((item) => {
            const active = currentPartId === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setPart(slot, item.id);
                  onClose();
                }}
                className={`group flex flex-col overflow-hidden rounded-xl border p-2 text-left transition ${
                  active
                    ? 'border-amber-500 bg-amber-500/15 ring-1 ring-amber-500/40'
                    : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-600 hover:bg-zinc-900'
                }`}
              >
                <div className="flex h-24 w-full items-center justify-center overflow-hidden rounded-lg bg-zinc-950 p-1.5">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.displayName ?? item.name}
                      className="h-full w-full object-contain transition group-hover:scale-105"
                    />
                  ) : (
                    <Swords className="h-8 w-8 text-amber-400/70" />
                  )}
                </div>
                <div className="mt-2 truncate text-xs font-semibold text-zinc-100">
                  {item.displayName ?? item.name}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(item.tags ?? []).slice(0, 2).map((t) => (
                    <span
                      key={t}
                      className="rounded bg-zinc-800/90 px-1.5 py-0.5 text-[9px] font-medium text-zinc-400"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
