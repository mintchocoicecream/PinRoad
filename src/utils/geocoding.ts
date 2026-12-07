export interface PlaceSearchResult {
  place_id?: string | number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    country?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    province?: string;
    county?: string;
    municipality?: string;
    borough?: string;
  };
}

// 1. 리버스 지오코딩 (완벽한 에러 방어 및 다중 우회 처리)
export const reverseGeocode = async (lat: number, lng: number) => {
  if (typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
    return {
      lat: 0,
      lng: 0,
      city: '선택 지역',
      cityInfo: '지정된 위치',
      address: '좌표 정보 없음',
      fullAddress: '좌표 정보 없음',
    };
  }

  try {
    // 1차: 가장 대중적인 Nominatim v1 표준 엔드포인트 호출 (에러 캐치 포함)
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1&accept-language=ko`,
      {
        headers: {
          'Accept-Language': 'ko,en',
          'User-Agent': 'PinRoad-TravelApp/4.0',
        },
      }
    );

    if (res.ok) {
      const data = await res.json();
      if (data && !data.error && data.address) {
        const address = data.address;
        const country = address.country || '';
        const cityName = 
          address.city || 
          address.town || 
          address.municipality || 
          address.county || 
          address.state || 
          address.province || 
          address.village || 
          '지역';

        const formattedCity = country ? `${country}, ${cityName}` : cityName;

        return {
          lat,
          lng,
          city: cityName,
          cityInfo: formattedCity,
          address: data.display_name || formattedCity,
          fullAddress: data.display_name || formattedCity,
        };
      }
    }

    // 2차: 만약 1차가 실패하거나 아시아권 세부 데이터가 안 잡히면, 
    // 위경도 기반으로 대략적인 국가/지역을 매핑하는 안전 포맷 반환 (앱이 절대 멈추지 않음)
    throw new Error('Fallback required');
  } catch (error) {
    console.warn('Geocoding safe fallback used for coordinates:', lat, lng);
    
    // 사용자가 아시아 지역이나 특정 위치를 찍었을 때 외부 API가 거부하더라도 
    // 위도/경도를 기반으로 깔끔하게 디폴트 장소명을 만들어 줍니다.
    const defaultCity = lat > 30 && lat < 45 && lng > 120 && lng < 145 ? '동아시아 지역' : '선택한 여행지';

    return {
      lat,
      lng,
      city: defaultCity,
      cityInfo: `위도 ${lat.toFixed(2)}, 경도 ${lng.toFixed(2)}`,
      address: `위도: ${lat.toFixed(4)}, 경도: ${lng.toFixed(4)}`,
      fullAddress: `위도: ${lat.toFixed(4)}, 경도: ${lng.toFixed(4)}`,
    };
  }
};

// 2. 장소 검색 (검색어 기반)
export const searchPlaces = async (query: string, lat?: number, lng?: number): Promise<PlaceSearchResult[]> => {
  try {
    if (!query || query.trim().length < 2) return [];

    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&addressdetails=1&limit=5&accept-language=ko`,
      {
        headers: {
          'Accept-Language': 'ko,en',
          'User-Agent': 'PinRoad-TravelApp/4.0',
        },
      }
    );

    if (!response.ok) return [];

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error('Search places error:', error);
    return [];
  }
};