import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Star,
  MapPin,
  Trash2,
  Edit3,
  ZoomIn,
  ChevronLeft,
  ChevronRight,
  FolderBookmark,
  Check,
  Search,
  Upload,
} from 'lucide-react';
import type { Place } from '../../types/place';
import { supabase } from '../../lib/supabase';
import { searchPlaces, type PlaceSearchResult } from '../../utils/geocoding';
import { placeService } from '../../services/placeService';

interface FolderOption {
  id: string;
  folderName: string;
  isDefault: boolean;
}

interface PlaceDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  place: Place | null;
  currentUserId?: string;
  onDelete: (placeId: string) => void;
  onUpdate: (
    placeId: string,
    updatedData: Partial<Place> & { lat?: number; lng?: number },
    folderIds?: string[]
  ) => void | Promise<void>;
  themeColorClass?: string;
  focusColorClass?: string;
  themeColor?: string;
}

const MAX_PHOTOS = 5;

const extractCoords = (p: Place | null): { lat?: number; lng?: number } => {
  if (!p) return {};
  const record = p as unknown as Record<string, unknown>;
  const rawLat = record.lat ?? record.latitude;
  const rawLng = record.lng ?? record.longitude;
  const lat =
    typeof rawLat === 'number'
      ? rawLat
      : typeof rawLat === 'string'
        ? parseFloat(rawLat)
        : undefined;
  const lng =
    typeof rawLng === 'number'
      ? rawLng
      : typeof rawLng === 'string'
        ? parseFloat(rawLng)
        : undefined;
  return {
    lat: lat !== undefined && !Number.isNaN(lat) ? lat : undefined,
    lng: lng !== undefined && !Number.isNaN(lng) ? lng : undefined,
  };
};

export const PlaceDetailModal: React.FC<PlaceDetailModalProps> = ({
  isOpen,
  onClose,
  place,
  currentUserId,
  onDelete,
  onUpdate,
  themeColorClass = 'bg-indigo-600 hover:bg-indigo-700',
  focusColorClass = 'focus:border-indigo-500',
  themeColor = 'indigo',
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState('');
  const [cityInfo, setCityInfo] = useState('');
  const [address, setAddress] = useState('');
  const [editCoords, setEditCoords] = useState<{ lat?: number; lng?: number }>({});
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [review, setReview] = useState('');

  // 사진 수정 상태 (기존 URL vs 새로 추가할 파일)
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [newPreviewUrls, setNewPreviewUrls] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // 장소 이름 자동완성 상태 (수정 모드 전용)
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const nameSearchContainerRef = useRef<HTMLDivElement | null>(null);

  // 폴더 상태
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [initialFolderIds, setInitialFolderIds] = useState<string[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState<boolean>(false);
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState<boolean>(false);

  // 사진 확대 보기 및 슬라이드 인덱스
  const [currentImageIndex, setCurrentImageIndex] = useState<number | null>(null);

  const scrollbarColorMap: Record<string, string> = {
    grape: 'scrollbar-thumb-indigo-300 hover:scrollbar-thumb-indigo-400',
    melon: 'scrollbar-thumb-emerald-300 hover:scrollbar-thumb-emerald-400',
    banana: 'scrollbar-thumb-yellow-300 hover:scrollbar-thumb-yellow-400',
    orange: 'scrollbar-thumb-amber-300 hover:scrollbar-thumb-amber-400',
    strawberry: 'scrollbar-thumb-rose-300 hover:scrollbar-thumb-rose-400',
    indigo: 'scrollbar-thumb-indigo-300 hover:scrollbar-thumb-indigo-400',
    emerald: 'scrollbar-thumb-emerald-300 hover:scrollbar-thumb-emerald-400',
    amber: 'scrollbar-thumb-amber-300 hover:scrollbar-thumb-amber-400',
    rose: 'scrollbar-thumb-rose-300 hover:scrollbar-thumb-rose-400',
  };
  const scrollbarThumbClass = scrollbarColorMap[themeColor] || scrollbarColorMap.indigo;

  const clearNewPhotoPreviews = useCallback((urls: string[]) => {
    urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const resetAutocomplete = useCallback(() => {
    setShowDropdown(false);
    setSearchResults([]);
    setIsSearching(false);
  }, []);

  const syncFormWithPlace = useCallback(
    (targetPlace: Place, previewUrlsToRevoke: string[] = []) => {
      clearNewPhotoPreviews(previewUrlsToRevoke);
      setName(targetPlace.name);
      setCityInfo(`${targetPlace.country}, ${targetPlace.city}`);
      setAddress(targetPlace.address);
      setEditCoords(extractCoords(targetPlace));
      setRating(targetPlace.rating);
      setReview(targetPlace.review || '');
      setExistingImages(Array.isArray(targetPlace.image_urls) ? targetPlace.image_urls : []);
      setNewPhotos([]);
      setNewPreviewUrls([]);
    },
    [clearNewPhotoPreviews]
  );

  // 사용자 폴더 목록 및 현재 장소가 속한 folder_places 조회
  const loadFolderState = useCallback(async () => {
    const ownerId = place?.user_id || currentUserId;
    if (!place?.id || !ownerId) return;

    setIsLoadingFolders(true);
    try {
      const [{ data: folderRows, error: foldersError }, { data: linkedRows, error: linkedError }] =
        await Promise.all([
          supabase
            .from('folders')
            .select('id, folder_name, is_default')
            .eq('user_id', ownerId)
            .order('is_default', { ascending: false })
            .order('sort_num', { ascending: true })
            .order('created_at', { ascending: true }),
          supabase.from('folder_places').select('folder_id').eq('place_id', place.id),
        ]);

      if (foldersError) throw foldersError;
      if (linkedError) throw linkedError;

      const options: FolderOption[] = (folderRows ?? []).map((row) => ({
        id: row.id,
        folderName: row.folder_name,
        isDefault: row.is_default === 'Y',
      }));

      const defaultIds = options.filter((f) => f.isDefault).map((f) => f.id);
      const linkedIds = (linkedRows ?? []).map((row) => row.folder_id);
      const mergedIds = Array.from(new Set([...defaultIds, ...linkedIds]));

      setFolders(options);
      setSelectedFolderIds(mergedIds);
      setInitialFolderIds(mergedIds);
    } catch (err) {
      console.error('장소 폴더 정보 조회 실패:', err);
      setFolders([]);
      setSelectedFolderIds([]);
      setInitialFolderIds([]);
    } finally {
      setIsLoadingFolders(false);
    }
  }, [place?.id, place?.user_id, currentUserId]);

  useEffect(() => {
    if (isOpen && place) {
      syncFormWithPlace(place);
      setIsEditing(false);
      setIsFolderPickerOpen(false);
      setCurrentImageIndex(null);
      resetAutocomplete();
      loadFolderState();
    }
  }, [isOpen, place, loadFolderState, resetAutocomplete, syncFormWithPlace]);

  // 컴포넌트 언마운트 시 생성된 ObjectURL 정리
  useEffect(() => {
    return () => {
      clearNewPhotoPreviews(newPreviewUrls);
    };
  }, [clearNewPhotoPreviews, newPreviewUrls]);

  useEffect(() => {
    if (!isEditing) {
      resetAutocomplete();
    }
  }, [isEditing, resetAutocomplete]);

  useEffect(() => {
    if (!showDropdown) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        nameSearchContainerRef.current &&
        !nameSearchContainerRef.current.contains(e.target as Node)
      ) {
        setShowDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showDropdown]);

  useEffect(() => {
    if (!isEditing || !showDropdown) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      if (name.trim().length >= 2) {
        setIsSearching(true);
        try {
          const results = await searchPlaces(name, editCoords.lat, editCoords.lng);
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
  }, [name, isEditing, showDropdown, editCoords.lat, editCoords.lng]);

  if (!isOpen || !place) return null;

  const isAuthor = currentUserId === place.user_id;
  const totalPhotoCount = existingImages.length + newPhotos.length;
  // 라이트박스 슬라이드용 현재 표시 이미지 목록
  const lightboxImages = isEditing
    ? [...existingImages, ...newPreviewUrls]
    : existingImages;

  const handleSelectSearchResult = (item: PlaceSearchResult) => {
    const placeName = item.name || item.display_name.split(',')[0];
    setName(placeName);
    setAddress(item.display_name);

    const parsedLat = parseFloat(item.lat);
    const parsedLng = parseFloat(item.lon);
    if (!Number.isNaN(parsedLat) && !Number.isNaN(parsedLng)) {
      setEditCoords({ lat: parsedLat, lng: parsedLng });
    }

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
      } else if (country || city) {
        setCityInfo(country || city);
      }
    }

    resetAutocomplete();
  };

  // 기존 등록 사진 삭제
  const handleRemoveExistingImage = (index: number) => {
    setExistingImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  // 새 사진 추가 (기존 + 신규 합산 최대 5장)
  const handleAddNewPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const selectedFiles = Array.from(e.target.files);
    const remainingSlots = MAX_PHOTOS - totalPhotoCount;

    if (remainingSlots <= 0) {
      alert(`사진은 최대 ${MAX_PHOTOS}장까지 등록할 수 있습니다.`);
      e.target.value = '';
      return;
    }

    const filesToAdd = selectedFiles.slice(0, remainingSlots);
    const urlsToAdd = filesToAdd.map((file) => URL.createObjectURL(file));

    setNewPhotos((prev) => [...prev, ...filesToAdd]);
    setNewPreviewUrls((prev) => [...prev, ...urlsToAdd]);
    e.target.value = '';
  };

  // 새로 추가하려던 사진 제거
  const handleRemoveNewPhoto = (index: number) => {
    if (newPreviewUrls[index]) {
      URL.revokeObjectURL(newPreviewUrls[index]);
    }
    setNewPhotos((prev) => prev.filter((_, idx) => idx !== index));
    setNewPreviewUrls((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleToggleFolder = (folder: FolderOption) => {
    if (!isEditing || folder.isDefault) return;

    setSelectedFolderIds((prev) =>
      prev.includes(folder.id) ? prev.filter((id) => id !== folder.id) : [...prev, folder.id]
    );
  };

  const syncFolderPlaces = async (finalFolderIds: string[]) => {
    if (!place.user_id) return;

    const toAdd = finalFolderIds.filter((id) => !initialFolderIds.includes(id));
    const toRemove = initialFolderIds.filter((id) => !finalFolderIds.includes(id));

    if (toAdd.length > 0) {
      const { error: insertError } = await supabase.from('folder_places').upsert(
        toAdd.map((folderId, index) => ({
          folder_id: folderId,
          place_id: place.id,
          user_id: place.user_id,
          sort_num: index,
        })),
        { onConflict: 'folder_id,place_id', ignoreDuplicates: true }
      );
      if (insertError) {
        console.error('폴더 연결 추가 실패:', insertError);
      }
    }

    if (toRemove.length > 0) {
      const { error: deleteError } = await supabase
        .from('folder_places')
        .delete()
        .eq('place_id', place.id)
        .eq('user_id', place.user_id)
        .in('folder_id', toRemove);
      if (deleteError) {
        console.error('폴더 연결 해제 실패:', deleteError);
      }
    }

    setInitialFolderIds(finalFolderIds);
  };

  const handleSaveEdit = async () => {
    if (isSaving) return;
    setIsSaving(true);

    try {
      const [country, city] = cityInfo.split(',').map((s) => s.trim());
      const defaultFolderIds = folders.filter((f) => f.isDefault).map((f) => f.id);
      const finalFolderIds = Array.from(new Set([...defaultFolderIds, ...selectedFolderIds]));

      // 새 사진이 있으면 Storage 업로드 후 기존 사진 URL과 합침
      let uploadedUrls: string[] = [];
      if (newPhotos.length > 0) {
        const ownerId = place.user_id || currentUserId;
        if (!ownerId) {
          throw new Error('사용자 정보를 확인할 수 없어 사진을 업로드할 수 없습니다.');
        }
        uploadedUrls = await placeService.uploadImages(ownerId, newPhotos);
      }

      const finalImageUrls = [...existingImages, ...uploadedUrls].slice(0, MAX_PHOTOS);

      await syncFolderPlaces(finalFolderIds);

      const updatedPayload: Partial<Place> & { lat?: number; lng?: number } = {
        name: name.trim(),
        country: country || place.country,
        city: city || place.city,
        address: address.trim(),
        rating,
        review,
        image_urls: finalImageUrls,
      };

      if (editCoords.lat !== undefined && editCoords.lng !== undefined) {
        updatedPayload.lat = editCoords.lat;
        updatedPayload.lng = editCoords.lng;
      }

      await onUpdate(place.id, updatedPayload, finalFolderIds);

      clearNewPhotoPreviews(newPreviewUrls);
      setExistingImages(finalImageUrls);
      setNewPhotos([]);
      setNewPreviewUrls([]);
      resetAutocomplete();
      setIsEditing(false);
      setIsFolderPickerOpen(false);
    } catch (err: any) {
      console.error('장소 수정 저장 실패:', err);
      alert(err?.message || '장소 정보 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelEdit = () => {
    syncFormWithPlace(place, newPreviewUrls);
    setSelectedFolderIds(initialFolderIds);
    resetAutocomplete();
    setIsEditing(false);
    setIsFolderPickerOpen(false);
  };

  const handlePrevImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (currentImageIndex !== null && lightboxImages.length > 0) {
      setCurrentImageIndex((prev) =>
        prev === 0 ? lightboxImages.length - 1 : (prev as number) - 1
      );
    }
  };

  const handleNextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (currentImageIndex !== null && lightboxImages.length > 0) {
      setCurrentImageIndex((prev) =>
        prev === lightboxImages.length - 1 ? 0 : (prev as number) + 1
      );
    }
  };

  const selectedFolders = folders.filter((f) => selectedFolderIds.includes(f.id));

  return (
    <div className="fixed inset-0 z-[4000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        className={`w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl animate-in fade-in zoom-in-95 duration-150 scrollbar-thin scrollbar-thumb-rounded-full ${scrollbarThumbClass} scrollbar-track-transparent`}
      >
        {/* 헤더 */}
        <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
          <span className="text-xs font-semibold text-slate-400">
            {isEditing ? '장소 정보 수정' : '장소 상세'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div ref={nameSearchContainerRef} className="relative">
            <label className="mb-1 block text-xs font-semibold text-slate-700">장소 이름</label>
            <div className="relative">
              <input
                type="text"
                value={name}
                disabled={!isEditing}
                onChange={(e) => {
                  setName(e.target.value);
                  if (isEditing) {
                    setShowDropdown(true);
                  }
                }}
                onFocus={() => {
                  if (isEditing && name.trim().length >= 2) {
                    setShowDropdown(true);
                  }
                }}
                placeholder={isEditing ? '장소명 검색 또는 직접 입력' : undefined}
                className={`w-full rounded-xl border border-slate-300 py-2.5 text-xs focus:outline-none ${
                  isEditing
                    ? `bg-white pl-9 pr-3 ${focusColorClass}`
                    : 'bg-slate-50 px-3 text-slate-700'
                }`}
              />
              {isEditing && (
                <Search className="absolute left-3 top-3 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              )}
            </div>

            {isEditing && showDropdown && (isSearching || searchResults.length > 0) && (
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
            <label className="mb-1 block text-xs font-semibold text-slate-700">도시 이름</label>
            <input
              type="text"
              value={cityInfo}
              disabled={!isEditing}
              onChange={(e) => setCityInfo(e.target.value)}
              className={`w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs focus:outline-none ${
                isEditing ? `bg-white ${focusColorClass}` : 'bg-slate-50 text-slate-700'
              }`}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">장소 좌표 / 주소</label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="text"
                value={address}
                disabled={!isEditing}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-transparent text-slate-700 focus:outline-none disabled:cursor-not-allowed"
              />
            </div>
          </div>

          <div className="relative">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              폴더{' '}
              {isEditing && (
                <span className="text-[11px] font-normal text-slate-400">(복수 선택 가능)</span>
              )}
            </label>

            {isEditing ? (
              <>
                <button
                  type="button"
                  disabled={isLoadingFolders}
                  onClick={() => setIsFolderPickerOpen((prev) => !prev)}
                  className={`flex min-h-[40px] w-full flex-wrap items-center justify-between gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-left text-xs text-slate-800 focus:outline-none cursor-pointer ${focusColorClass}`}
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
                      <span className="text-slate-400">선택된 폴더 없음</span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-slate-400 shrink-0">
                    {isFolderPickerOpen ? '닫기' : '폴더 선택'}
                  </span>
                </button>

                {isFolderPickerOpen && !isLoadingFolders && (
                  <div className="absolute z-20 mt-1 max-h-44 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    {folders.map((folder) => {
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
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="flex min-h-[40px] w-full flex-wrap items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs">
                <FolderBookmark className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                {isLoadingFolders ? (
                  <span className="text-slate-400">폴더 불러오는 중...</span>
                ) : selectedFolders.length > 0 ? (
                  selectedFolders.map((folder) => (
                    <span
                      key={folder.id}
                      className="inline-flex items-center rounded-lg bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200"
                    >
                      {folder.folderName}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400">지정된 폴더 없음</span>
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
                      onClick={() => isEditing && setRating(star - 0.5)}
                      onMouseEnter={() => isEditing && setHoverRating(star - 0.5)}
                      onMouseLeave={() => isEditing && setHoverRating(null)}
                    />

                    <div
                      className="absolute top-0 right-0 w-1/2 h-full z-10"
                      onClick={() => isEditing && setRating(star)}
                      onMouseEnter={() => isEditing && setHoverRating(star)}
                      onMouseLeave={() => isEditing && setHoverRating(null)}
                    />
                  </div>
                );
              })}
              <span className="ml-2 text-xs font-semibold text-slate-600">{rating} / 5점</span>
            </div>
          </div>

          {/* 사진 영역 (읽기 모드: 기존 사진 확대 보기 / 수정 모드: 기존 사진 삭제 + 새 사진 추가) */}
          {(existingImages.length > 0 || newPreviewUrls.length > 0 || isEditing) && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isEditing ? `사진 관리 (${totalPhotoCount}/${MAX_PHOTOS})` : '등록된 사진'}
              </label>
              <div className="flex flex-wrap gap-2">
                {existingImages.map((url, idx) => (
                  <div
                    key={`existing-${url}-${idx}`}
                    onClick={() => !isEditing && setCurrentImageIndex(idx)}
                    className={`group relative h-16 w-16 overflow-hidden rounded-xl border border-slate-200 shadow-sm transition-transform ${
                      isEditing ? '' : 'cursor-pointer hover:scale-105'
                    }`}
                  >
                    <img
                      src={url}
                      alt={`place-${idx}`}
                      onClick={() => isEditing && setCurrentImageIndex(idx)}
                      className={`h-full w-full object-cover ${isEditing ? 'cursor-pointer' : ''}`}
                    />
                    {isEditing ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveExistingImage(idx);
                        }}
                        title="기존 사진 삭제"
                        className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4 text-white" />
                      </button>
                    ) : (
                      <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white pointer-events-none">
                        <ZoomIn className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                ))}

                {isEditing &&
                  newPreviewUrls.map((url, idx) => (
                    <div
                      key={`new-${url}-${idx}`}
                      className="group relative h-16 w-16 overflow-hidden rounded-xl border border-slate-200 shadow-sm"
                    >
                      <img
                        src={url}
                        alt={`new-preview-${idx}`}
                        onClick={() => setCurrentImageIndex(existingImages.length + idx)}
                        className="h-full w-full object-cover cursor-pointer"
                      />
                      <span className="pointer-events-none absolute left-1 top-1 rounded bg-slate-900/75 px-1 py-0.5 text-[9px] font-medium text-white">
                        신규
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveNewPhoto(idx);
                        }}
                        title="새 사진 제거"
                        className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4 text-white" />
                      </button>
                    </div>
                  ))}

                {isEditing && totalPhotoCount < MAX_PHOTOS && (
                  <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 text-slate-400 transition-colors hover:border-slate-400 hover:text-slate-600">
                    <Upload className="h-4 w-4" />
                    <span className="mt-1 text-[10px] font-medium">추가</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleAddNewPhotos}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">리뷰</label>
            <textarea
              rows={2}
              value={review}
              disabled={!isEditing}
              onChange={(e) => setReview(e.target.value)}
              className={`w-full resize-none rounded-xl border border-slate-300 p-2.5 text-xs focus:outline-none ${
                isEditing ? `bg-white ${focusColorClass}` : 'bg-slate-50 text-slate-700'
              }`}
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <div>
              {isAuthor && !isEditing && (
                <button
                  type="button"
                  onClick={() => onDelete(place.id)}
                  className="flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  삭제
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isAuthor &&
                (isEditing ? (
                  <>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleCancelEdit}
                      className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleSaveEdit}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-md disabled:opacity-50 cursor-pointer ${themeColorClass}`}
                    >
                      {isSaving ? '저장 중...' : '저장'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className={`flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-md cursor-pointer ${themeColorClass}`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    수정
                  </button>
                ))}
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 사진 슬라이드 및 라이트박스 팝업 */}
      {currentImageIndex !== null && lightboxImages.length > 0 && (
        <div
          onClick={() => setCurrentImageIndex(null)}
          className="fixed inset-0 z-[5000] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm cursor-zoom-out animate-in fade-in duration-200"
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setCurrentImageIndex(null)}
              className="absolute -top-12 right-0 rounded-xl bg-white/10 p-2 text-white hover:bg-white/25 transition-colors cursor-pointer backdrop-blur-md"
            >
              <X className="h-6 w-6" />
            </button>

            {lightboxImages.length > 1 && (
              <button
                type="button"
                onClick={handlePrevImage}
                className="absolute left-[-50px] top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-3 text-white hover:bg-white/30 transition-colors cursor-pointer backdrop-blur-md"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            <img
              src={lightboxImages[currentImageIndex]}
              alt={`Expanded place photo ${currentImageIndex + 1}`}
              className="max-w-full max-h-[80vh] object-contain rounded-2xl shadow-2xl border border-white/10"
            />

            {lightboxImages.length > 1 && (
              <button
                type="button"
                onClick={handleNextImage}
                className="absolute right-[-50px] top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-3 text-white hover:bg-white/30 transition-colors cursor-pointer backdrop-blur-md"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}

            <div className="absolute -bottom-10 rounded-full bg-black/60 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md tracking-wider">
              {currentImageIndex + 1} / {lightboxImages.length}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};