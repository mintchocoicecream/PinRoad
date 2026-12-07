import React, { useState, useEffect, useCallback } from 'react';
import { X, Search, Star, Upload, MapPin, Trash2, FolderBookmark, Check } from 'lucide-react';
import { searchPlaces, type PlaceSearchResult } from '../../utils/geocoding';
import { useAuthStore } from '../../store/useAuthStore';
import { supabase } from '../../lib/supabase';

export interface NewPlaceData {
  name: string;
  cityInfo: string;
  address: string;
  lat: number;
  lng: number;
  rating: number;
  review: string;
  photos: File[];
  selectedFolderIds: string[];
}

interface FolderOption {
  id: string;
  folderName: string;
  isDefault: boolean;
}

interface AddPlaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialLocation: {
    lat: number;
    lng: number;
    city: string;
    cityInfo: string;
    address: string;
  } | null;
  onSubmit: (data: NewPlaceData) => void;
  themeColorClass?: string;
  focusColorClass?: string;
  themeColor?: string; // 스크롤바 색상 연동용
}

export const AddPlaceModal: React.FC<AddPlaceModalProps> = ({
  isOpen,
  onClose,
  initialLocation,
  onSubmit,
  themeColorClass = 'bg-indigo-600 hover:bg-indigo-700',
  focusColorClass = 'focus:border-indigo-500',
  themeColor = 'indigo',
}) => {
  const { user } = useAuthStore();
  const [name, setName] = useState('');
  const [cityInfo, setCityInfo] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({ lat: 0, lng: 0 });
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [review, setReview] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);

  // 폴더 선택 상태
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState<boolean>(false);
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState<boolean>(false);

  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  // 테마별 스크롤바 색상 매핑
  const scrollbarColorMap: Record<string, string> = {
    indigo: 'scrollbar-thumb-indigo-300 hover:scrollbar-thumb-indigo-400',
    emerald: 'scrollbar-thumb-emerald-300 hover:scrollbar-thumb-emerald-400',
    amber: 'scrollbar-thumb-amber-300 hover:scrollbar-thumb-amber-400',
    rose: 'scrollbar-thumb-rose-300 hover:scrollbar-thumb-rose-400',
  };
  const scrollbarThumbClass = scrollbarColorMap[themeColor] || scrollbarColorMap.indigo;

  // folders 테이블에서 사용자 폴더 목록 조회
  const loadFolders = useCallback(async () => {
    if (!user?.id) {
      setFolders([]);
      setSelectedFolderIds([]);
      return;
    }

    setIsLoadingFolders(true);
    try {
      const { data, error } = await supabase
        .from('folders')
        .select('id, folder_name, is_default')
        .eq('user_id', user.id)
        .order('is_default', { ascending: false })
        .order('sort_num', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) throw error;

      const options: FolderOption[] = (data ?? []).map((row) => ({
        id: row.id,
        folderName: row.folder_name,
        isDefault: row.is_default === 'Y',
      }));

      setFolders(options);

      // 기본 폴더('내 장소')는 항상 기본 선택 상태로 초기화
      const defaultIds = options.filter((f) => f.isDefault).map((f) => f.id);
      setSelectedFolderIds(defaultIds);
    } catch (err) {
      console.error('폴더 목록 조회 오류:', err);
      setFolders([]);
      setSelectedFolderIds([]);
    } finally {
      setIsLoadingFolders(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (isOpen) {
      loadFolders();
      setIsFolderPickerOpen(false);
    }
  }, [isOpen, loadFolders]);


  useEffect(() => {
    if (initialLocation) {
      setCityInfo(initialLocation.cityInfo || initialLocation.city || '');
      setAddress(initialLocation.address || '');
      setCoords({ lat: initialLocation.lat, lng: initialLocation.lng });
      setName('');
      setRating(5);
      setReview('');
      setPhotos([]);
      setPreviewUrls([]);
    }
  }, [initialLocation, isOpen]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (name.trim().length >= 2 && showDropdown) {
        setIsSearching(true);
        try {
          const results = await searchPlaces(name, coords.lat, coords.lng);
          setSearchResults(Array.isArray(results) ? results : []);
        } catch (err) {
          console.error('장소 검색 오류:', err);
          setSearchResults([]);
        } finally {
          setIsSearching(false);
        }
      } else {
        setSearchResults([]);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [name, showDropdown, coords.lat, coords.lng]);

  const handleToggleFolder = (folder: FolderOption) => {
    if (folder.isDefault) return;

    setSelectedFolderIds((prev) =>
      prev.includes(folder.id) ? prev.filter((id) => id !== folder.id) : [...prev, folder.id]
    );
  };

  const handleSelectSearchResult = (item: PlaceSearchResult) => {
    const placeName = item.name || item.display_name.split(',')[0];
    setName(placeName);
    setAddress(item.display_name);
    setCoords({ lat: parseFloat(item.lat), lng: parseFloat(item.lon) });

    if (item.address) {
      const country = item.address.country || '';
      const city =
        item.address.city ||
        item.address.town ||
        item.address.village ||
        item.address.state ||
        item.address.province ||
        item.address.county ||
        item.address.municipality ||
        item.address.borough ||
        '';
      if (country && city) {
        setCityInfo(`${country}, ${city}`);
      }
    }
    setShowDropdown(false);
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const selectedFiles = Array.from(e.target.files);
    const remainingSlots = 5 - photos.length;

    if (remainingSlots <= 0) {
      alert('사진은 최대 5장까지 등록할 수 있습니다.');
      return;
    }

    const filesToAdd = selectedFiles.slice(0, remainingSlots);
    setPhotos((prev) => [...prev, ...filesToAdd]);

    const newUrls = filesToAdd.map((file) => URL.createObjectURL(file));
    setPreviewUrls((prev) => [...prev, ...newUrls]);
  };

  const handleRemovePhoto = (index: number) => {
    URL.revokeObjectURL(previewUrls[index]);
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    setPreviewUrls((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !cityInfo.trim() || !address.trim()) {
      alert('필수 항목을 모두 입력해주세요.');
      return;
    }

    // '내 장소' 기본 폴더 ID는 무조건 포함하고 중복 제거
    const defaultFolderIds = folders.filter((f) => f.isDefault).map((f) => f.id);
    const finalFolderIds = Array.from(new Set([...defaultFolderIds, ...selectedFolderIds]));

    onSubmit({
      name: name.trim(),
      cityInfo: cityInfo.trim(),
      address: address.trim(),
      lat: coords.lat,
      lng: coords.lng,
      rating,
      review: review.trim(),
      photos,
      selectedFolderIds: finalFolderIds,
    });
  };

  if (!isOpen) return null;

  const selectedFolders = folders.filter((f) => selectedFolderIds.includes(f.id));

  return (
    <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className={`w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl animate-in fade-in zoom-in-95 duration-150 scrollbar-thin scrollbar-thumb-rounded-full ${scrollbarThumbClass} scrollbar-track-transparent`}>
        
        {/* 헤더 */}
        <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
          <h2 className="text-base font-bold text-slate-800">장소 등록</h2>
          <button
            onClick={onClose}
            className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              장소 이름 <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setShowDropdown(true);
                }}
                onFocus={() => setShowDropdown(true)}
                placeholder="장소명 검색 또는 직접 입력"
                className={`w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-xs focus:outline-none ${focusColorClass}`}
                required
              />
              <Search className="absolute left-3 top-3 h-3.5 w-3.5 text-slate-400" />
            </div>

            {showDropdown && (isSearching || searchResults.length > 0) && (
              <div className="absolute z-20 mt-1 max-h-40 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                {isSearching ? (
                  <div className="p-2 text-center text-[11px] text-slate-500">검색 중...</div>
                ) : (
                  searchResults.map((item, idx) => (
                    <button
                      type="button"
                      key={item.place_id || idx}
                      onClick={() => handleSelectSearchResult(item)}
                      className="flex w-full flex-col border-b border-slate-100 px-3 py-2 text-left last:border-none hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <span className="text-xs font-medium text-slate-800">
                        {item.name || item.display_name.split(',')[0]}
                      </span>
                      <span className="truncate text-[10px] text-slate-400">
                        {item.display_name}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              도시 이름 (국가명, 도시이름) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={cityInfo}
              onChange={(e) => setCityInfo(e.target.value)}
              placeholder="예: 대한민국, 서울"
              className={`w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs text-slate-800 focus:bg-white focus:outline-none ${focusColorClass}`}
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              장소 좌표 / 주소 <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-transparent text-slate-700 focus:outline-none"
                required
              />
            </div>
          </div>

          <div className="relative">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              폴더 지정 <span className="text-[11px] font-normal text-slate-400">(복수 선택 가능)</span>
            </label>

            <button
              type="button"
              disabled={isLoadingFolders}
              onClick={() => setIsFolderPickerOpen((prev) => !prev)}
              className={`flex min-h-[40px] w-full flex-wrap items-center justify-between gap-1.5 rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2 text-left text-xs text-slate-800 focus:bg-white focus:outline-none cursor-pointer ${focusColorClass}`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <FolderBookmark className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                {isLoadingFolders ? (
                  <span className="text-slate-400">폴더 불러오는 중...</span>
                ) : selectedFolders.length > 0 ? (
                  selectedFolders.map((folder) => (
                    <span
                      key={folder.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      {folder.folderName}
                      {!folder.isDefault && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFolder(folder);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              handleToggleFolder(folder);
                            }
                          }}
                          className="rounded-full p-0.5 hover:bg-slate-300/80 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </span>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-500">내 장소</span>
                )}
              </div>
              <span className="text-[11px] font-medium text-slate-400 shrink-0">
                {isFolderPickerOpen ? '닫기' : '폴더 선택'}
              </span>
            </button>

            {isFolderPickerOpen && !isLoadingFolders && (
              <div className="absolute z-20 mt-1 max-h-44 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                {folders.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-slate-400">
                    등록된 폴더가 없습니다. 저장 시 내 장소에 자동 포함됩니다.
                  </div>
                ) : (
                  folders.map((folder) => {
                    const isChecked = folder.isDefault || selectedFolderIds.includes(folder.id);
                    return (
                      <button
                        type="button"
                        key={folder.id}
                        disabled={folder.isDefault}
                        onClick={() => handleToggleFolder(folder)}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                          folder.isDefault
                            ? 'bg-slate-50 text-slate-500 cursor-default'
                            : 'text-slate-700 hover:bg-slate-100 cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <span>{folder.folderName}</span>
                          {folder.isDefault && (
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                              기본 포함
                            </span>
                          )}
                        </span>
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            isChecked
                              ? 'border-slate-800 bg-slate-800 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isChecked && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
          
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">별점</label>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => {
                const currentVal = hoverRating ?? rating;
                const fillStatus = currentVal >= star ? 1 : currentVal >= star - 0.5 ? 0.5 : 0;

                return (
                  <div key={star} className="relative p-0.5 flex items-center cursor-pointer">
                    <Star className="h-5 w-5 text-slate-200" />
                    {fillStatus > 0 && (
                      <div 
                        className="absolute top-0.5 left-0.5 overflow-hidden pointer-events-none"
                        style={{ width: fillStatus === 0.5 ? '50%' : '100%' }}
                      >
                        <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
                      </div>
                    )}
                    <div
                      className="absolute top-0 left-0 w-1/2 h-full z-10"
                      onClick={() => setRating(star - 0.5)}
                      onMouseEnter={() => setHoverRating(star - 0.5)}
                      onMouseLeave={() => setHoverRating(null)}
                    />
                    <div
                      className="absolute top-0 right-0 w-1/2 h-full z-10"
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(null)}
                    />
                  </div>
                );
              })}
              <span className="ml-2 text-xs font-semibold text-slate-600">
                {rating.toFixed(1)} / 5.0점
              </span>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              사진 등록 ({photos.length}/5)
            </label>
            <div className="flex flex-wrap gap-2">
              {previewUrls.map((url, idx) => (
                <div
                  key={url}
                  className="group relative h-16 w-16 overflow-hidden rounded-xl border border-slate-200 shadow-sm"
                >
                  <img src={url} alt={`preview-${idx}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(idx)}
                    className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4 text-white" />
                  </button>
                </div>
              ))}

              {photos.length < 5 && (
                <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 text-slate-400 transition-colors hover:border-slate-400 hover:text-slate-600">
                  <Upload className="h-4 w-4" />
                  <span className="mt-1 text-[10px] font-medium">추가</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">리뷰</label>
            <textarea
              rows={2}
              value={review}
              onChange={(e) => setReview(e.target.value)}
              placeholder="이 장소에서의 추억이나 팁을 남겨보세요."
              className={`w-full resize-none rounded-xl border border-slate-300 p-2.5 text-xs focus:outline-none ${focusColorClass}`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              className={`rounded-xl px-5 py-2 text-xs font-semibold text-white shadow-md transition-all cursor-pointer ${themeColorClass}`}
            >
              저장하기
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};