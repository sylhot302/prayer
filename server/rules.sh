#!/bin/bash
# 기도 알림 저장소 보안 규칙 적용 (구글 클라우드 셸에서 실행)
set -e
P=gen-lang-client-0258864133
gcloud config set project $P >/dev/null
T=$(gcloud auth print-access-token)
curl -sfL "https://sylhot302.github.io/prayer/firestore.rules?t=$RANDOM" -o /tmp/prayer.rules
python3 -c "import json;print(json.dumps({'source':{'files':[{'name':'firestore.rules','content':open('/tmp/prayer.rules').read()}]}}))" > /tmp/prayer_rules.json
RS=$(curl -s -X POST -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H "Content-Type: application/json" \
  -d @/tmp/prayer_rules.json "https://firebaserules.googleapis.com/v1/projects/$P/rulesets" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('name',''))" )
if [ -z "$RS" ]; then echo "규칙 만들기에 실패했어요. 이 화면을 캡처해 주세요."; exit 1; fi
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H "Content-Type: application/json" \
  -d "{\"release\":{\"name\":\"projects/$P/releases/cloud.firestore\",\"rulesetName\":\"$RS\"}}" "https://firebaserules.googleapis.com/v1/projects/$P/releases/cloud.firestore")
echo "규칙 적용 결과: $CODE (200이면 성공)"
