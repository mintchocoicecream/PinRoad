import React, { useState, useEffect } from 'react';
import { X, FolderPlus, Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';

export interface CreatedFolderItem {
  id: string;
  name: string;
  isDefault?: boolean;
  isPublic?: 'Y' | 'N';
}

interface FolderCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  nextSortNum?: number;
  onCreated: (folder: CreatedFolderItem) => void;
  themeColor?: string;
  themeColorClass?: string;
  focusColorClass?: string;
  focusBorderClass?: string;
}

export const FolderCreateModal: React.FC<FolderCreateModalProps> = ({
  isOpen,
  onClose,
  userId,
  nextSortNum = 0,
  onCreated,
  themeColor = 'grape',
  themeColorClass,
  focusColorClass,
}) => {
  const [folderName, setFolderName] = useState('');
  const [isPublic, setIsPublic] = useState<'Y' | 'N'>('N'); // yes('Y') / no('N')
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const themeStyleMap: Record<
    string,
    {
      buttonClass: string;
      focusClass: string;
      radioActiveClass: string;
    }
  > = {
    grape: {
      buttonClass: 'bg-indigo-600 hover:bg-indigo-700',
      focusClass: 'focus:border-indigo-500',
      radioActiveClass: 'border-indigo-600 bg-indigo-600 text-white',
    },
    melon: {
      buttonClass: 'bg-emerald-600 hover:bg-emerald-700',
      focusClass: 'focus:border-emerald-500',
      radioActiveClass: 'border-emerald-600 bg-emerald-600 text-white',
    },
    banana: {
      buttonClass: 'bg-yellow-500 hover:bg-yellow-600',
      focusClass: 'focus:border-yellow-500',
      radioActiveClass: 'border-yellow-500 bg-yellow-500 text-white',
    },
    orange: {
      buttonClass: 'bg-amber-600 hover:bg-amber-700',
      focusClass: 'focus:border-amber-500',
      radioActiveClass: 'border-amber-600 bg-amber-600 text-white',
    },
    strawberry: {
      buttonClass: 'bg-rose-600 hover:bg-rose-700',
      focusClass: 'focus:border-rose-500',
      radioActiveClass: 'border-rose-600 bg-rose-600 text-white',
    },
  };

  const activeTheme = themeStyleMap[themeColor] || themeStyleMap.grape;
  const resolvedButtonClass = themeColorClass || activeTheme.buttonClass;
  const resolvedFocusClass = focusColorClass || activeTheme.focusClass;

  useEffect(() => {
    if (isOpen) {
      setFolderName('');
      setIsPublic('N');
      setErrorMsg('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = folderName.trim();

    if (!trimmedName) {
      setErrorMsg('폴더명을 입력해 주세요.');
      return;
    }

    if (!userId) {
      setErrorMsg('로그인 사용자 정보를 찾을 수 없습니다.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      // folders 테이블 컬럼명에 맞춰 insert (is_visible 컬럼이 boolean 또는 'Y'/'N'인지 확인 필요)
      const { data, error } = await supabase
        .from('folders')
        .insert({
          user_id: userId,
          folder_name: trimmedName,
          is_default: 'N',
          is_visible: isPublic,
          sort_num: nextSortNum,
        })
        .select('id, folder_name, is_default, is_visible')
        .single();

      if (error) throw error;

      onCreated({
        id: data.id,
        name: data.folder_name,
        isDefault: data.is_default === 'Y',
        isPublic: data.is_visible === 'Y' ? 'Y' : 'N',
      });

      onClose();
    } catch (err) {
      console.error('새 폴더 생성 실패:', err);
      setErrorMsg('폴더를 저장하는 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[4000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
      >
        {/* 헤더 */}
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-1.5">
            <FolderPlus className="h-4 w-4 text-slate-500" />
            <span className="text-xs font-semibold text-slate-600">새 폴더 추가</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 폴더명 입력창 */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              폴더명
            </label>
            <input
              type="text"
              value={folderName}
              onChange={(e) => {
                setFolderName(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="예: 한국 서울 투어"
              maxLength={40}
              autoFocus
              className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none transition ${resolvedFocusClass}`}
            />
          </div>

          {/* 공개 여부 (라운드 체크 / 라디오 형태) */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              공개 여부
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                role="radio"
                aria-checked={isPublic === 'Y'}
                onClick={() => setIsPublic('Y')}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer ${
                  isPublic === 'Y'
                    ? 'border-slate-800 bg-slate-50 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <span>공개 (Yes)</span>
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border transition ${
                    isPublic === 'Y'
                      ? activeTheme.radioActiveClass
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {isPublic && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={isPublic === 'N'}
                onClick={() => setIsPublic('N')}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer ${
                  isPublic === 'N'
                    ? 'border-slate-800 bg-slate-50 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <span>비공개 (No)</span>
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border transition ${
                    isPublic === 'N'
                      ? activeTheme.radioActiveClass
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {isPublic === 'N' && <Check className="h-2.5 w-2.5 stroke-[3]" />}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-rose-600">{errorMsg}</p>
          )}

          {/* 하단 버튼 */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-md cursor-pointer disabled:opacity-50 ${resolvedButtonClass}`}
            >
              {isSubmitting ? '저장 중...' : '저장'}
            </button>
          </div>
        </form>
      </div>
    </div>
    
  );
  
};