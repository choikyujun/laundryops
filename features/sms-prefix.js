// features/sms-prefix.js
// 관리자 알림 SMS 머리말 [CEgo플랫폼] → [LaundryOps]
// (쎄고 포털 문자와 같은 번호로 와서 헷갈리지 않게)
//
// 방식: window.fetch 래핑. app_v38.js는 send-sms를 functions.invoke가 아니라
//       fetch('.../functions/v1/send-sms', { body: JSON.stringify({ receiver, message }) })로 부른다.
// 대상: URL이 /functions/v1/send-sms 이고 body.message가 "[CEgo플랫폼]"으로 시작할 때만.
// 그 밖의 호출(send-kakao, account-admin, supabase REST 등)이나 형식이 다르면 원래 요청 그대로 보냄.
(function () {
    if (window.__smsPrefixWrapped) return;
    var origFetch = window.fetch;
    if (typeof origFetch !== 'function') return;
    window.__smsPrefixWrapped = true;

    var OLD = '[CEgo플랫폼]';
    var NEW = '[LaundryOps]';

    window.fetch = function (input, init) {
        try {
            var url = typeof input === 'string' ? input : (input && input.url) || '';
            if (/\/functions\/v1\/send-sms(\?|$)/.test(url) &&
                init && typeof init.body === 'string') {
                var body = JSON.parse(init.body);
                if (body && typeof body.message === 'string' && body.message.indexOf(OLD) === 0) {
                    body.message = NEW + body.message.slice(OLD.length);
                    var newInit = Object.assign({}, init, { body: JSON.stringify(body) });
                    return origFetch.call(this, input, newInit);
                }
            }
        } catch (e) {
            console.warn('[sms-prefix] 변환 건너뜀, 원래 요청 그대로 보냄', e);
        }
        return origFetch.apply(this, arguments);
    };
})();
