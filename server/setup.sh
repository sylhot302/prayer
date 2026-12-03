#!/bin/bash
# 기도 알림 서버 설치 스크립트 (구글 클라우드 셸에서 실행)
set -e
P=gen-lang-client-0258864133
R=asia-northeast3
gcloud config set project $P >/dev/null
echo "1/5 필요한 기능 켜는 중... (1~2분)"
gcloud services enable cloudfunctions.googleapis.com cloudbuild.googleapis.com run.googleapis.com artifactregistry.googleapis.com cloudscheduler.googleapis.com fcm.googleapis.com firestore.googleapis.com
N=$(gcloud projects describe $P --format='value(projectNumber)')
SA=$N-compute@developer.gserviceaccount.com
echo "2/5 권한 설정 중..."
for role in roles/cloudbuild.builds.builder roles/datastore.user roles/firebasecloudmessaging.admin roles/logging.logWriter roles/artifactregistry.writer roles/storage.objectViewer; do
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA --role=$role --condition=None --quiet >/dev/null
done
echo "3/5 서버 파일 받는 중..."
D=$HOME/prayer-push; rm -rf $D; mkdir -p $D; cd $D
curl -sfL "https://sylhot302.github.io/prayer/server/index.js?t=$RANDOM" -o index.js
curl -sfL "https://sylhot302.github.io/prayer/server/package.json?t=$RANDOM" -o package.json
KEY_FILE=$HOME/.prayer-push-key
[ -f $KEY_FILE ] || openssl rand -hex 24 > $KEY_FILE
KEY=$(cat $KEY_FILE)
echo "4/5 서버 기능 올리는 중... (3~5분)"
gcloud functions deploy prayerPush --gen2 --runtime=nodejs20 --region=$R --source=. \
  --entry-point=prayerPush --trigger-http --allow-unauthenticated --memory=256Mi \
  --timeout=60s --max-instances=2 --service-account=$SA --set-env-vars=PUSH_KEY=$KEY --quiet
URL=$(gcloud functions describe prayerPush --gen2 --region=$R --format='value(serviceConfig.uri)')
echo "5/5 1분마다 실행 예약 중..."
gcloud scheduler jobs delete prayer-push-every-minute --location=$R --quiet >/dev/null 2>&1 || true
gcloud scheduler jobs create http prayer-push-every-minute --location=$R --schedule="* * * * *" \
  --time-zone="Asia/Seoul" --uri="$URL" --http-method=POST --headers="x-push-key=$KEY" \
  --attempt-deadline=60s --quiet >/dev/null
echo "시험 실행 결과:"
curl -s -X POST -H "x-push-key: $KEY" "$URL"; echo
echo "===== 모두 끝났습니다 ====="
