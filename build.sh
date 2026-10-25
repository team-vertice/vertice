# Exporta diretamente no formato Docker; "docker save" pode gerar um tar OCI
# híbrido que o importador do Portainer interpreta como contendo várias imagens.
set -e
sudo docker buildx build \
  --provenance=false \
  --output type=docker,dest=vertice-server-2.1.0.tar \
  --tag vertice-server:latest \
  .
sudo chown cesar:cesar vertice-server-2.1.0.tar
