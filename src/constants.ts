import type { Site } from './types'

export const DEFAULT_SITES: Site[] = [
{ id: 'main', name: 'NTK', url: 'https://sbxh1.com', parser: 'ntk' },
{ id: 'bookkor', name: '북코', url: 'https://002.bookkor.com', parser: 'inertia' },
]
export const BOOKKOR_GENRES = [
{ label: '현대', value: 'modern' },
{ label: '판타지', value: 'fantasy' },
{ label: '무협', value: 'murim' },
{ label: '스포츠', value: 'sports' },
{ label: '로맨스', value: 'romance' },
{ label: 'BL', value: 'bl' },
{ label: 'GL', value: 'gl' },
{ label: '라노벨', value: 'lightnovel' },
{ label: '기타', value: 'etc' },
]
export const BOOKKOR_PLATFORMS = [
{ label: '노벨피아', value: '노벨피아' },
{ label: '네이버 시리즈', value: '네이버 시리즈' },
{ label: '문피아', value: '문피아' },
{ label: '카카오페이지', value: '카카오페이지' },
{ label: '리디', value: '리디' },
{ label: '원스토리', value: '원스토리' },
{ label: '조아라', value: '조아라' },
{ label: '기타', value: '기타' },
]
// false(기본): 실제 페이지를 웹뷰로 로드해 렌더링된 본문을 읽는다(makeFetchBodyInertiaJS).
// true: /_eb 를 직접 호출하는 빠른 경로. 서버가 본문을 오염시켜 보내는 문제가 있어 기본은 꺼 둔다.
export const USE_INERTIA_FAST_BODY = false
// true: 북코 페이지가 스스로 보내는 /_eb 응답을 가로채 본문을 바로 읽는다(실패하면 기존 DOM 추출로 폴백).
export const USE_EB_INTERCEPT = true
// 일괄 다운로드에서 화와 화 사이에 일부러 두는 간격(서버 부담 완화). 최소값 + 랜덤 지터.
export const BATCH_GAP_MIN_MS = 600
export const BATCH_GAP_JITTER_MS = 500
export const batchGap = () => BATCH_GAP_MIN_MS + Math.floor(Math.random() * BATCH_GAP_JITTER_MS)
export const FILTER_DATA = {
genres: [
{ label: '판타지', value: 'fantasy' }, { label: '무협', value: 'wuxia' }, { label: '현대', value: 'modern' },
{ label: '성인(19)', value: 'adult19' }, { label: 'BL', value: 'bl' }, { label: '로맨스판타지', value: 'romance_fantasy' },
{ label: '로맨스', value: 'romance' }, { label: '라이트노벨', value: 'light_novel' }, { label: '기타 장르', value: 'etc' }
],
platforms: [
{ label: '사용자', value: 'user' }, { label: '노벨피아', value: 'novelpia' }, { label: '북토끼', value: 'booktoki' },
{ label: '카카오페이지', value: 'kakaopage' }, { label: '문피아', value: 'munpia' }, { label: '조아라', value: 'joara' },
{ label: '시리즈', value: 'series' }, { label: '리디북스', value: 'ridi' }, { label: '기타 플랫폼', value: 'etc' }
],
tags: [
{ label: '하렘', value: '하렘' }, { label: '현대판타지', value: '현대판타지' }, { label: 'TS', value: 'TS' },
{ label: '집착', value: '집착' }, { label: '일상', value: '일상' }, { label: '먼치킨', value: '먼치킨' },
{ label: '순애', value: '순애' }, { label: '아카데미', value: '아카데미' }, { label: '착각', value: '착각' },
{ label: '빙의', value: '빙의' }, { label: '중세', value: '중세' }, { label: '성장', value: '성장' },
{ label: '피폐', value: '피폐' }, { label: '전생', value: '전생' }, { label: '후회', value: '후회' },
{ label: '남성향', value: '남성향' }, { label: '조교', value: '조교' }, { label: '백합', value: '백합' },
{ label: '코미디', value: '코미디' }, { label: '헌터', value: '헌터' }, { label: '인터넷방송', value: '인터넷방송' },
{ label: '이세계', value: '이세계' }, { label: '게임', value: '게임' }, { label: '얀데레', value: '얀데레' },
{ label: '회귀', value: '회귀' }, { label: '드라마', value: '드라마' }, { label: '약피폐', value: '약피폐' },
{ label: 'SF', value: 'SF' }, { label: '남녀역전', value: '남녀역전' }, { label: 'NTL', value: 'NTL' },
{ label: '퓨전', value: '퓨전' }, { label: '아포칼립스', value: '아포칼립스' }, { label: '떡타지', value: '떡타지' },
{ label: '환생', value: '환생' }, { label: '근친', value: '근친' }, { label: '복수', value: '복수' },
{ label: '상태창', value: '상태창' }, { label: '능욕', value: '능욕' }, { label: 'NTR', value: 'NTR' },
{ label: '최면', value: '최면' }, { label: '모험', value: '모험' }, { label: '힐링', value: '힐링' },
{ label: '써줘용', value: '써줘용' }, { label: '구원', value: '구원' }, { label: '대체역사', value: '대체역사' },
{ label: '인외', value: '인외' }, { label: '기타', value: '기타' }, { label: '스포츠', value: '스포츠' },
{ label: '러브코미디', value: '러브코미디' }, { label: 'SM', value: 'SM' }, { label: '생존', value: '생존' },
{ label: '노맨스', value: '노맨스' }, { label: '다크판타지', value: '다크판타지' }, { label: '히어로', value: '히어로' },
{ label: '여주인공', value: '여주인공' }, { label: '마법소녀', value: '마법소녀' }, { label: '갤러리', value: '갤러리' },
{ label: '천재', value: '천재' }, { label: '전쟁', value: '전쟁' }, { label: '역키잡', value: '역키잡' },
{ label: '용사', value: '용사' }, { label: '캣파이트', value: '캣파이트' }, { label: '세뇌', value: '세뇌' },
{ label: '시스템', value: '시스템' }, { label: '타락', value: '타락' }, { label: '암타', value: '암타' },
{ label: '나데나데', value: '나데나데' }, { label: '성장형먼치킨', value: '성장형먼치킨' }, { label: '암컷타락', value: '암컷타락' },
{ label: '빌런', value: '빌런' }, { label: '영지', value: '영지' }, { label: '던전', value: '던전' },
{ label: '좀비', value: '좀비' }, { label: '노예', value: '노예' }, { label: '상식개변', value: '상식개변' },
{ label: '유부녀', value: '유부녀' }, { label: '커뮤니티', value: '커뮤니티' }, { label: '마법', value: '마법' },
{ label: '버튜버', value: '버튜버' }, { label: '이종족', value: '이종족' }
]
}
