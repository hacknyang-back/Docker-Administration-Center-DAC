# Hello World

컨테이너 하나가 메시지를 출력하고 종료합니다.

## 실행

```bash
cd ~/dac-workspace/hello-world
docker compose up       # 메시지를 출력하고 끝납니다 (터미널에서 --wait 를 붙이면 할 일을 마쳤어도 실패로 끝납니다. DAC의 up 은 종료 코드 0을 보고 성공으로 알립니다)
docker compose ps -a
```

## 해 볼 것

1. docker compose up
2. 출력의 "Hello from Docker!" 확인
3. 컨테이너가 Exited (0) 상태인 이유: 메인 프로세스가 끝났기 때문

## 정리

```bash
docker compose down          # 데이터(볼륨) 유지
docker compose down --volumes  # 데이터까지 삭제
```

이미지: `hello-world:latest`
