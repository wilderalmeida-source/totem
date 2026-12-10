# App Android do Comercial

App Android (Capacitor) que abre `https://comercial.sistemacri.com.br/comercial/visitas`, com login próprio do sistema e notificações das visitas.

O app só mostra o sistema. Telas, regras e permissões continuam no servidor. Uma mudança nas telas do Comercial vale no app na hora, sem gerar um APK novo. Só é preciso gerar um APK novo quando mudam o ícone, o nome, o endereço ou o Firebase.

## Como funciona

1. **Cloudflare Tunnel:** o `cloudflared` (no `docker-compose`) publica `comercial.sistemacri.com.br` sem abrir porta no roteador.
2. **Portão (`comercial-gateway/nginx.conf`):** deixa passar só o login e as telas e APIs do Comercial. As outras páginas voltam para a agenda e as outras APIs respondem 404.
3. **Notificações:** ao entrar no app, o celular é registrado para o usuário logado. O back envia:
   - um lembrete até 24 h antes da visita;
   - outro na última hora antes dela;
   - um pedido de resultado 30 min depois do fim, se a visita continuar "agendada";
   - um aviso quando a gestão marca uma visita para a pessoa.
4. **Ao tocar na notificação,** o app abre a visita. Ao clicar em **Sair,** o celular deixa de receber avisos.

## 1. Túnel (uma vez)

1. No painel do Cloudflare, abra **Zero Trust > Networks > Tunnels > Create a tunnel** e escolha **Cloudflared**. Dê o nome `totem-comercial`.
2. Copie o token que aparece no comando de instalação (o texto longo depois de `--token`).
3. No servidor, crie o arquivo `.env.tunnel` ao lado do `docker-compose.yml`, com uma linha:
   ```
   TUNNEL_TOKEN=<token copiado>
   ```
4. Ainda no túnel, em **Public Hostname**, preencha:
   - **Subdomain:** `comercial`
   - **Domain:** `sistemacri.com.br`
   - **Service:** `HTTP` e `comercial-gateway:8080`
5. Rode `docker compose up -d comercial-gateway cloudflared`.
6. Teste no celular, fora do Wi-Fi da clínica: `https://comercial.sistemacri.com.br` deve abrir o login. Depois do login, deve abrir a agenda de visitas.

## 2. Firebase (uma vez)

1. Em https://console.firebase.google.com, crie um projeto com a conta Google da clínica. O Analytics não é necessário.
2. **Adicionar app > Android**, com o pacote `br.com.sistemacri.comercial`. Baixe o `google-services.json` e coloque em `mobile/android/app/google-services.json`. Esse arquivo não vai para o git.
3. Em **Configurações do projeto > Contas de serviço > Gerar nova chave privada**, baixe o JSON. Ele é um **segredo**: fica só no servidor.
   - Copie o arquivo para o servidor. Por exemplo, `./secrets/firebase-comercial.json`.
   - Monte o arquivo no container do backend, somente leitura: `- ./secrets/firebase-comercial.json:/app/secrets/firebase.json:ro`.
   - No `.env.backend`, acrescente `FIREBASE_SERVICE_ACCOUNT_FILE=/app/secrets/firebase.json`.
4. Reinicie o backend.

## 3. Gerar o APK

Requisitos (já existem nesta máquina): Node, JDK 21 ou mais novo e o Android SDK (`ANDROID_HOME`).

```
cd mobile
npm install
npm run apk:debug
```

Saída: `android/app/build/outputs/apk/debug/app-debug.apk`.

Para distribuir à equipe, use o APK assinado (release):

1. Crie a chave uma única vez e guarde-a com segurança. Sem ela, não dá para publicar atualizações por cima do app instalado.
   ```
   keytool -genkey -v -keystore comercial.jks -alias comercial -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Configure a assinatura em `android/app/build.gradle` (`signingConfigs`) ou gere o APK pelo Android Studio, em **Build > Generate Signed App Bundle / APK**.

## Instalar nos celulares

1. Envie o APK, por exemplo por WhatsApp ou Drive.
2. No celular, permita **instalar apps desconhecidos** para o app usado na instalação.
3. Abra o app, faça login e aceite as notificações.
4. Para conferir, peça a um gestor para marcar uma visita para a pessoa: a notificação deve chegar.

Em alguns aparelhos (Xiaomi, Samsung, Motorola) é preciso tirar o app da **economia de bateria** para os lembretes chegarem na hora.
