import React, { useCallback, useEffect, useState } from 'react';
import { 
  FolderBookmark, 
  Plus, 
  Search, 
  SlidersHorizontal, 
  Star, 
  MapPin, 
  Image as ImageIcon,
  MoreVertical
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useSettingsStore } from '../../store/useSettingsStore'; // 💡 테마 상태 스토어 임포트
import { supabase } from '../../lib/supabase';
import { FolderCreateModal, type CreatedFolderItem } from '../../components/folders/FolderCreateModal';
import type { Place } from '../../types/place';
import { PlaceDetailModal } from '../../components/map/PlaceDetailModal';
import { placeService } from '../../services/placeService';

interface PlaceItem {
  id: string;
  name: string;
  country: string;
  city: string;
  rating: number;
  comment: string;
  imageUrls: string[];
  createdAt: string;
}

interface Folder {
  id: string;
  name: string;
  isDefault?: boolean;
}

export const PlacesView: React.FC = () => {
  const { user } = useAuthStore();
  const { themeColor } = useSettingsStore(); // 💡 환경설정 테마 색상 가져오기
  
  // 💡 테마별 동적 클래스 정의
  const themeClasses: Record<string, {
    activeBtn: string;
    defaultBadge: string;
    addHover: string;
    focusBorder: string;
  }> = {
    grape: {
      activeBtn: 'bg-indigo-600 text-white shadow-sm',
      defaultBadge: 'bg-indigo-700 text-white',
      addHover: 'hover:border-indigo-400 hover:text-indigo-600',
      focusBorder: 'focus:border-indigo-500',
    },
    melon: {
      activeBtn: 'bg-emerald-600 text-white shadow-sm',
      defaultBadge: 'bg-emerald-700 text-white',
      addHover: 'hover:border-emerald-400 hover:text-emerald-600',
      focusBorder: 'focus:border-emerald-500',
    },
    banana: {
      activeBtn: 'bg-yellow-500 text-white shadow-sm',
      defaultBadge: 'bg-yellow-700 text-white',
      addHover: 'hover:border-yellow-400 hover:text-yellow-600',
      focusBorder: 'focus:border-yellow-500',
    },
    orange: {
      activeBtn: 'bg-amber-600 text-white shadow-sm',
      defaultBadge: 'bg-amber-700 text-white',
      addHover: 'hover:border-amber-400 hover:text-amber-600',
      focusBorder: 'focus:border-amber-500',
    },
    strawberry: {
      activeBtn: 'bg-rose-600 text-white shadow-sm',
      defaultBadge: 'bg-rose-700 text-white',
      addHover: 'hover:border-rose-400 hover:text-rose-600',
      focusBorder: 'focus:border-rose-500',
    },
  };

  const currentTheme = themeClasses[themeColor] || themeClasses.grape;

  // --- 상태 관리 (추후 Supabase 연동 시 교체) ---
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  
  const [isLoadingFolders, setIsLoadingFolders] = useState<boolean>(false);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'name' | 'rating' | 'date'>('name');

  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState<boolean>(false);

  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);

  // PlaceItem -> PlaceDetailModal용 Place 객체 변환
  const mapItemToDetailPlace = (item: PlaceItem): Place => ({
    ...(item as unknown as Place),
    id: item.id,
    user_id: user?.id ?? '',
    name: item.name,
    country: item.country,
    city: item.city,
    address: (item as unknown as { address?: string }).address ?? '',
    rating: item.rating,
    review: item.comment,
    image_urls: item.imageUrls,
  });

  // 모달에서 수정 저장 시 목록 및 모달 상태 반영
  const handleUpdatePlace = async (
    placeId: string,
    updatedData: Partial<Place> & { lat?: number; lng?: number },
    folderIds?: string[]
  ) => {
    // 1. Supabase places 테이블 업데이트 payload 구성
    const dbUpdatePayload: Record<string, unknown> = {};

    if (updatedData.name !== undefined) dbUpdatePayload.name = updatedData.name;
    if (updatedData.country !== undefined) dbUpdatePayload.country = updatedData.country;
    if (updatedData.city !== undefined) dbUpdatePayload.city = updatedData.city;
    if (updatedData.address !== undefined) dbUpdatePayload.address = updatedData.address;
    if (updatedData.rating !== undefined) dbUpdatePayload.rating = updatedData.rating;

    if (updatedData.review !== undefined) {
      dbUpdatePayload.review = updatedData.review;
    }

    // 자동완성 선택으로 갱신된 좌표가 있다면 함께 저장 (DB 컬럼명 확인 후 조정)
    if (updatedData.lat !== undefined) dbUpdatePayload.lat = updatedData.lat;
    if (updatedData.lng !== undefined) dbUpdatePayload.lng = updatedData.lng;

    const { data: updatedRow, error } = await supabase
      .from('places')
      .update(dbUpdatePayload)
      .eq('id', placeId)
      .select()
      .single();

    if (error) {
      console.error('장소 DB 업데이트 실패:', error);
      alert('장소 정보 저장 중 오류가 발생했습니다.');
      return;
    }

    // 2. 목록(places) 상태 갱신
    setPlaces((prev) => {
      const nextList = prev.map((item) => {
        if (item.id !== placeId) return item;

        const nextReview =
          updatedData.review !== undefined
            ? updatedData.review
            : (updatedRow?.review ?? item.review);
        const nextComment =
          updatedData.review !== undefined
            ? updatedData.review
            : (updatedRow?.comment ?? item.comment);
        const nextImageUrls =
          updatedData.image_urls !== undefined
            ? updatedData.image_urls
            : (updatedRow?.image_urls ?? item.imageUrls);

        return {
          ...item,
          ...updatedRow,
          name: updatedData.name ?? updatedRow?.name ?? item.name,
          country: updatedData.country ?? updatedRow?.country ?? item.country,
          city: updatedData.city ?? updatedRow?.city ?? item.city,
          address: updatedData.address ?? updatedRow?.address ?? item.address,
          rating: updatedData.rating ?? updatedRow?.rating ?? item.rating,
          review: nextReview,
          comment: nextComment,
          imageUrls: nextImageUrls,
        };
      });

      // 현재 선택된 폴더에서 제외된 경우 목록에서 제거
      if (folderIds && selectedFolderId && !folderIds.includes(selectedFolderId)) {
        return nextList.filter((item) => item.id !== placeId);
      }

      return nextList;
    });

    // 3. 상세 모달용 selectedPlace 상태 갱신
    setSelectedPlace((prev) => {
      if (!prev || prev.id !== placeId) return prev;
      return {
        ...prev,
        ...updatedData,
        ...updatedRow,
        review: updatedData.review ?? updatedRow?.review ?? prev.review,
      };
    });
  };

  // 모달에서 삭제 시 목록에서 제거 및 닫기
  const handleDeletePlace = (placeId: string) => {
    setPlaces((prev) => prev.filter((item) => item.id !== placeId));
    setSelectedPlace((prev) => (prev?.id === placeId ? null : prev));
  };



  const handleFolderCreated = (newFolder: CreatedFolderItem) => {
    setFolders((prev) => [...prev, newFolder]);
    setSelectedFolderId(newFolder.id);
  };

  // 1. Supabase folders 목록 조회
  const loadFolders = useCallback(async () => {
    if (!user?.id) {
      setFolders([]);
      setSelectedFolderId('');
      return;
    }

    setIsLoadingFolders(true);

    try {
      const { data, error } = await supabase
        .from('folders')
        .select('id, folder_name, is_default, sort_num, created_at')
        .eq('user_id', user.id)
        .order('is_default', { ascending: false })
        .order('sort_num', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) throw error;

      const mappedFolders: Folder[] = (data ?? []).map((row) => ({
        id: row.id,
        name: row.folder_name,
        isDefault: row.is_default === 'Y',
      }));

      setFolders(mappedFolders);

      if (mappedFolders.length > 0) {
        setSelectedFolderId((prev) => {
          const stillExists = mappedFolders.some((f) => f.id === prev);
          if (stillExists) return prev;
          const defaultFolder = mappedFolders.find((f) => f.isDefault);
          return defaultFolder ? defaultFolder.id : mappedFolders[0].id;
        });
      } else {
        setSelectedFolderId('');
      }
    } catch (err) {
      console.error('폴더 목록 조회 실패:', err);
      setFolders([]);
    } finally {
      setIsLoadingFolders(false);
    }
  }, [user?.id]);

  // 2. 선택된 폴더에 속한 장소 목록 조회
  const loadPlacesByFolder = useCallback(async (folderId: string) => {
    if (!folderId) {
      setPlaces([]);
      return;
    }

    setIsLoadingPlaces(true);
    try {
      const { data: linkedRows, error: linkedError } = await supabase
        .from('folder_places')
        .select('place_id, sort_num')
        .eq('folder_id', folderId)
        .order('sort_num', { ascending: true });

      if (linkedError) throw linkedError;

      const placeIds = Array.from(
        new Set((linkedRows ?? []).map((row) => row.place_id).filter(Boolean))
      );

      if (placeIds.length === 0) {
        setPlaces([]);
        return;
      }

      const { data: placeRows, error: placesError } = await supabase
        .from('places')
        .select('*')
        .in('id', placeIds);

      if (placesError) throw placesError;

      // folder_places의 placeIds 순서를 유지하며 매핑
      const placeMap = new Map(
        (placeRows ?? []).map((row) => [
          row.id,
          {
            id: row.id,
            name: row.name ?? '',
            country: row.country ?? '',
            city: row.city ?? '',
            address: row.address ?? '',
            rating: Number(row.rating ?? 0),
            comment: row.comment ?? row.review ?? '',
            imageUrls: Array.isArray(row.image_urls)
              ? row.image_urls
              : Array.isArray(row.imageUrls)
              ? row.imageUrls
              : [],
            createdAt: row.created_at ?? row.createdAt ?? '',
          } as PlaceItem,
        ])
      );

      const orderedPlaces = placeIds
        .map((id) => placeMap.get(id))
        .filter((item): item is PlaceItem => Boolean(item));

      setPlaces(orderedPlaces);
    } catch (err) {
      console.error('폴더 내 장소 목록 조회 실패:', err);
      setPlaces([]);
    } finally {
      setIsLoadingPlaces(false);
    }
  }, []);

  useEffect(() => {
    loadFolders();
  }, [loadFolders]);

  useEffect(() => {
    if (selectedFolderId) {
      loadPlacesByFolder(selectedFolderId);
    } else {
      setPlaces([]);
    }
  }, [selectedFolderId, loadPlacesByFolder]);

  // 검색 및 정렬 로직
  const filteredPlaces = places
    .filter(
      (place) =>
        place.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        place.city.toLowerCase().includes(searchQuery.toLowerCase()) ||
        place.country.toLowerCase().includes(searchQuery.toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name, 'ko');
      } else if (sortBy === 'rating') {
        return b.rating - a.rating;
      } else {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });

    const selectedFolderName =
    folders.find((f) => f.id === selectedFolderId)?.name || '선택된 폴더';

  return (
    <div className="flex-1 bg-slate-50 p-8 overflow-y-auto">
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">장소 관리</h1>
          <p className="text-xs text-slate-500 mt-1">
            내 장소부터 친구가 공유한 장소까지 자유롭게 담고, 폴더별로 지도 표시 여부를 선택할 수 있습니다.
          </p>
        </div>

        <div className="space-y-6">
          
          {/* 1. 상단 폴더 목록 (가로 배열 및 폴더 추가 버튼) */}
          <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
            {folders.map((folder) => {
              const isSelected = selectedFolderId === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedFolderId(folder.id)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                    isSelected
                      ? currentTheme.activeBtn
                      : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <FolderBookmark className="w-4 h-4 shrink-0" />
                  <span>{folder.name}</span>
                  {folder.isDefault && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md ${isSelected ? currentTheme.defaultBadge : 'bg-slate-100 text-slate-500'}`}>
                      기본
                    </span>
                  )}
                </button>
              );
            })}

            {/* 폴더 추가 버튼 */}
            <button
              type="button"
              onClick={() => setIsCreateFolderOpen(true)}
              className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 bg-white/50 text-slate-600 text-xs font-semibold hover:bg-white transition shrink-0 cursor-pointer ${currentTheme.addHover}`}
            >
              <Plus className="w-4 h-4" />
              <span>폴더 추가</span>
            </button>
          </div>

          {/* 2. 하단 장소 목록 섹션 (검색 및 정렬 바) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-sm">
                  {folders.find(f => f.id === selectedFolderId)?.name || '선택된 폴더'}
                </h3>
                <span className="text-xs font-semibold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">
                  {filteredPlaces.length}개
                </span>
              </div>

              {/* 검색 및 정렬 컨트롤 영역 */}
              <div className="flex items-center gap-2.5">
                {/* 검색 입력창 */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="장소 이름 또는 도시 검색..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={`w-52 pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none transition ${currentTheme.focusBorder}`}
                  />
                </div>

                {/* 정렬 옵션 셀렉트 */}
                <div className="relative flex items-center">
                  <SlidersHorizontal className="absolute left-3 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'name' | 'rating' | 'date')}
                    className={`pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none appearance-none cursor-pointer transition ${currentTheme.focusBorder}`}
                  >
                    <option value="name">이름순 (ㄱㄴㄷ/ABC)</option>
                    <option value="rating">별점 높은 순</option>
                    <option value="date">최근 등록일 순</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 3. 장소 리스트 카드들 */}
            <div className="space-y-3">
              {isLoadingPlaces ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  장소 목록을 불러오는 중입니다...
                </div>
              ) : filteredPlaces.length > 0 ? (
                filteredPlaces.map((place, index) => {
                  const photoCount = place.imageUrls.length;
                  const thumbnail = place.imageUrls[0];

                  return (
                    <div
                      key={place.id}
                      onClick={() => setSelectedPlace(mapItemToDetailPlace(place))}
                      className="flex items-center gap-4 p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-200 transition group"
                    >
                      <span className="text-xs font-bold text-slate-400 w-5 text-center shrink-0">
                        {index + 1}
                      </span>

                      <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-slate-200 shrink-0">
                        {thumbnail ? (
                          <img
                            src={thumbnail}
                            alt={place.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <ImageIcon className="w-5 h-5" />
                          </div>
                        )}
                        {photoCount > 0 && (
                          <span className="absolute bottom-1 right-1 bg-black/65 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-md backdrop-blur-xs">
                            {photoCount}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-bold text-slate-900 truncate">
                            {place.name}
                          </h4>
                          <span className="text-[11px] text-slate-400 flex items-center gap-0.5 shrink-0">
                            <MapPin className="w-3 h-3" />
                            {place.country} / {place.city}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="flex items-center text-amber-500 text-xs font-semibold gap-0.5">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {place.rating.toFixed(1)}
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 mt-1 truncate">{place.comment}</p>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPlace(mapItemToDetailPlace(place));
                        }}
                        className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-white transition opacity-0 group-hover:opacity-100 cursor-pointer"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="py-16 text-center text-slate-400 text-xs">
                  등록된 장소가 없거나 검색 결과가 없습니다.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <FolderCreateModal
        isOpen={isCreateFolderOpen}
        onClose={() => setIsCreateFolderOpen(false)}
        userId={user?.id}
        nextSortNum={folders.length}
        onCreated={handleFolderCreated}
        themeColor={themeColor}
        focusBorderClass={currentTheme.focusBorder}
      />
      <PlaceDetailModal
            isOpen={Boolean(selectedPlace)}
            onClose={() => setSelectedPlace(null)}
            place={selectedPlace}
            currentUserId={user?.id}
            onDelete={handleDeletePlace}
            onUpdate={handleUpdatePlace}
            themeColor={themeColor}
          />
    </div>
    
  );
};