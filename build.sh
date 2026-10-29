# Exports directly in Docker format; "docker save" can produce a hybrid OCI
# tar that the Portainer importer reads as containing several images.
set -e
sudo docker buildx build \
  --provenance=false \
  --output type=docker,dest=vertice-server-2.2.0.tar \
  --tag vertice-server:latest \
  .
sudo chown cesar:cesar vertice-server-2.2.0.tar
