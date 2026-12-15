import type { NextConfig } from "next";

// snippet API 개발 경로와 운영 경로를 환경별로 분기합니다.
const SNIPPET_API_PROXY_TARGET =
	process.env.NODE_ENV === "development"
		? "http://localhost:3010/api/snippet/:path*"
		: "https://be.xodud1202.kro.kr/api/snippet/:path*";

// 업무관리 API 개발 경로와 운영 경로를 환경별로 분기합니다.
const WORK_API_PROXY_TARGET =
	process.env.NODE_ENV === "development"
		? "http://localhost:3010/api/work/:path*"
		: "https://be.xodud1202.kro.kr/api/work/:path*";

// 새 뉴스 요약 조회만 개발환경의 로컬 Spring으로 연결합니다.
const NEWS_SUMMARY_API_PROXY_TARGET =
	process.env.NODE_ENV === "development"
		? "http://localhost:3010/api/news/daily/summary/:path*"
		: "https://be.xodud1202.kro.kr/api/news/daily/summary/:path*";

// 공개 게시글 API는 개발환경에서 로컬 Spring으로 연결합니다.
const RESUME_NOTICE_API_PROXY_TARGET =
	process.env.NODE_ENV === "development"
		? "http://localhost:3010/api/resume/notice/:path*"
		: "https://be.xodud1202.kro.kr/api/resume/notice/:path*";

const nextConfig: NextConfig = {
    output: 'standalone',
    images: {
        // 1) 도메인 허용할 때
        remotePatterns: [
          {
            protocol: 'https',
            hostname: 'image.xodud1202.kro.kr',
            pathname: '/publist/**',
          },
        ],
        unoptimized: true,
    },
    /**
     * react-resume.nextConfig.rewrites : /api 요청을 백엔드로 프록시한다.
     */
    async rewrites() {
        return {afterFiles: [
            {
                // 개인정보 처리방침 조회에서도 /api 접두사를 그대로 유지합니다.
                source: '/api/resume/notice/:path*',
                destination: RESUME_NOTICE_API_PROXY_TARGET,
            },
            {
                // 기존 뉴스 모아보기 프록시와 독립된 요약 조회 경로입니다.
                source: '/api/news/daily/summary/:path*',
                destination: NEWS_SUMMARY_API_PROXY_TARGET,
            },
            {
                // 뉴스 API: 백엔드 경로에 /api/ 접두사 유지
                source: '/api/last/news/:path*',
                destination: `https://be.xodud1202.kro.kr/api/last/news/:path*`,
            },
            {
                // snippet API: 개발환경은 로컬 Spring, 운영환경은 기존 백엔드로 프록시
                source: '/api/snippet/:path*',
                destination: SNIPPET_API_PROXY_TARGET,
            },
            {
                // work API: 개발환경은 로컬 Spring, 운영환경은 기존 백엔드로 프록시
                source: '/api/work/:path*',
                destination: WORK_API_PROXY_TARGET,
            },
            ], fallback: [{
                // 기존 API 프록시: /api/* → be.xodud1202.kro.kr/api/*
                source: '/api/:path*',
                destination: `https://be.xodud1202.kro.kr/api/:path*`,
            }]};
    },
    /**
     * react-resume.nextConfig.headers : FedCM 비지원 브라우저의 Google GIS popup fallback 을 위해 COOP를 완화합니다.
     */
    async headers() {
        return [
            {
                source: '/work/household/login',
                headers: [{key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups'}],
            },
            {
                // 스니펫 로그인과 작업 화면에서 popup fallback 이 끊기지 않도록 same-origin-allow-popups 를 유지합니다.
                source: '/snippet/:path*',
                headers: [
                    {
                        key: 'Cross-Origin-Opener-Policy',
                        value: 'same-origin-allow-popups',
                    },
                ],
            },
        ];
    },
};

export default nextConfig;
