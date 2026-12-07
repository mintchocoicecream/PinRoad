import { supabase } from '../lib/supabase';
import { type NewPlaceData } from '../components/map/AddPlaceModal';
import type { Place } from '../types/place';
import { useAuthStore } from '../store/useAuthStore';

export const placeService = {
  /**
   * 1. 사진 파일들을 Supabase Storage에 업로드하고 Public URL 배열을 반환받는 함수
   */
  async uploadImages(userId: string, photos: File[]): Promise<string[]> {
    if (!photos || photos.length === 0) return [];

    const uploadPromises = photos.map(async (file, index) => {
      const fileExt = file.name.split('.').pop() || 'jpg';
      const fileName = `${Date.now()}_${index}.${fileExt}`;
      const filePath = `${userId}/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('place-photos')
        .upload(filePath, file, { upsert: false });

      if (uploadError) {
        throw new Error(`이미지 업로드 실패: ${uploadError.message}`);
      }

      const { data } = supabase.storage
        .from('place-photos')
        .getPublicUrl(filePath);

      return data.publicUrl;
    });

    return await Promise.all(uploadPromises);
  },

  /**
   * 사용자의 기본 폴더('내 장소', is_default = 'Y') ID를 가져오거나 생성하는 헬퍼
   */
  async getOrCreateDefaultFolderId(userId: string): Promise<string> {
    const { data: existingFolder, error: selectError } = await supabase
      .from('folders')
      .select('id')
      .eq('user_id', userId)
      .eq('is_default', 'Y')
      .order('sort_num', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (selectError) {
      throw new Error(`기본 폴더 조회 실패: ${selectError.message}`);
    }

    if (existingFolder?.id) {
      return existingFolder.id;
    }

    const { data: createdFolder, error: insertError } = await supabase
      .from('folders')
      .insert({
        user_id: userId,
        folder_name: '내 장소',
        is_default: 'Y',
        is_visible: 'N',
        sort_num: 0,
      })
      .select('id')
      .single();

    if (insertError || !createdFolder?.id) {
      throw new Error(`기본 폴더 생성 실패: ${insertError?.message ?? '알 수 없는 오류'}`);
    }

    return createdFolder.id;
  },

  /**
   * 3. 장소 데이터와 사진 URL들을 받아 places 테이블에 저장하고,
   *    '내 장소' 기본 폴더 + 선택한 폴더들에 folder_places로 연결하는 함수
   */
  async createPlace(userId: string, data: NewPlaceData) {
    let insertedPlaceId: string | null = null;

    try {
      let imageUrls: string[] = [];
      if (data.photos && data.photos.length > 0) {
        imageUrls = await this.uploadImages(userId, data.photos);
      }

      const [country, city] = data.cityInfo.split(',').map((s) => s.trim());

      const { data: insertedData, error: insertError } = await supabase
        .from('places')
        .insert([
          {
            user_id: userId,
            name: data.name,
            country: country || '알 수 없는 국가',
            city: city || '알 수 없는 도시',
            address: data.address,
            lat: data.lat,
            lng: data.lng,
            rating: data.rating,
            review: data.review || null,
            image_urls: imageUrls,
          },
        ])
        .select()
        .single();

      if (insertError || !insertedData) {
        throw new Error(`장소 저장 실패: ${insertError?.message ?? '알 수 없는 오류'}`);
      }

      insertedPlaceId = insertedData.id;

      // '내 장소' 기본 폴더 ID 확보 + 모달에서 선택한 폴더 ID 병합(중복 제거)
      const defaultFolderId = await this.getOrCreateDefaultFolderId(userId);
      const targetFolderIds = Array.from(
        new Set([defaultFolderId, ...(data.selectedFolderIds ?? []).filter(Boolean)])
      );

      const folderPlaceRows = targetFolderIds.map((folderId, index) => ({
        folder_id: folderId,
        place_id: insertedData.id,
        user_id: userId,
        sort_num: index,
      }));

      const { error: linkError } = await supabase
        .from('folder_places')
        .upsert(folderPlaceRows, {
          onConflict: 'folder_id,place_id',
          ignoreDuplicates: true,
        });

      if (linkError) {
        throw new Error(`폴더 연결 실패: ${linkError.message}`);
      }

      return { success: true, data: insertedData };
    } catch (error: any) {
      // 폴더 연결 실패 시 places에 들어간 데이터 롤백
      if (insertedPlaceId) {
        await supabase
          .from('places')
          .delete()
          .eq('id', insertedPlaceId)
          .eq('user_id', userId);
      }
      console.error('createPlace Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * 3. 사용자의 등록된 장소 목록을 가져오는 함수
   */
  async getPlaces(): Promise<Place[]> {
    const userId = useAuthStore.getState().user?.id;

    if (!userId) {
      return [];
    }

    const { data, error } = await supabase
      .from('places')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('getPlaces Error:', error);
      return [];
    }

    return data || [];
  },

  /**
   * 💡 4. 특정 장소 정보를 수정하는 함수 (updatePlace)
   */
  async updatePlace(placeId: string, updatedFields: Partial<Place>) {
    try {
      const { data, error } = await supabase
        .from('places')
        .update({
          ...updatedFields,
          updated_at: new Date().toISOString(),
        })
        .eq('id', placeId)
        .select()
        .single();

      if (error) {
        throw new Error(`장소 수정 실패: ${error.message}`);
      }

      return { success: true, data };
    } catch (error: any) {
      console.error('updatePlace Error:', error);
      return { success: false, error: error.message };
    }
  },

  /**
   * 💡 5. 특정 장소를 삭제하는 함수 (deletePlace)
   */
  async deletePlace(placeId: string) {
    try {
      const { error } = await supabase
        .from('places')
        .delete()
        .eq('id', placeId);

      if (error) {
        throw new Error(`장소 삭제 실패: ${error.message}`);
      }

      return { success: true };
    } catch (error: any) {
      console.error('deletePlace Error:', error);
      return { success: false, error: error.message };
    }
  },


};