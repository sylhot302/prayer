#!/bin/bash
# 기도 알림 저장소 보안 규칙 적용 (구글 클라우드 셸에서 실행)
P=gen-lang-client-0258864133
echo "지금 계정: $(gcloud config get-value account 2>/dev/null)"
gcloud config set project $P >/dev/null 2>&1
T=$(gcloud auth print-access-token)
curl -sfL "https://sylhot302.github.io/prayer/firestore.rules?t=$RANDOM" -o /tmp/prayer.rules || { echo "규칙 파일을 못 받았어요"; exit 1; }
python3 -c "import json;print(json.dumps({'source':{'files':[{'name':'firestore.rules','content':open('/tmp/prayer.rules').read()}]}}))" > /tmp/prayer_rules.json
OUT=$(curl -s -X POST -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H "Content-Type: application/json" -d @/tmp/prayer_rules.json "https://firebaserules.googleapis.com/v1/projects/$P/rulesets")
RS=$(echo "$OUT" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('name',''))" 2>/dev/null)
if [ -z "$RS" ]; then echo "1단계(규칙 만들기) 실패:"; echo "$OUT" | head -c 600; echo; exit 1; fi
echo "1단계 성공"
OUT2=$(curl -s -w "\n%{http_code}" -X PATCH -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H "Content-Type: application/json" \
  -d "{\"release\":{\"name\":\"projects/$P/releases/cloud.firestore\",\"rulesetName\":\"$RS\"}}" "https://firebaserules.googleapis.com/v1/projects/$P/releases/cloud.firestore")
CODE=$(echo "$OUT2" | tail -1)
echo "규칙 적용 결과: $CODE (200이면 성공)"
[ "$CODE" = "200" ] || echo "$OUT2" | head -c 600
