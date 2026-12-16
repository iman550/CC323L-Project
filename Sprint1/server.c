
#define _GNU_SOURCE

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <errno.h>
#include <fcntl.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include <sys/epoll.h>

#define PORT 8080
#define MAX_EVENTS 64
#define BACKLOG 128
#define BUFFER_SIZE 1024

int main(void)
{
    int server_fd, epoll_fd;
    struct sockaddr_in server_addr;
    struct epoll_event event, events[MAX_EVENTS];

    // 1. Create non-blocking TCP listener
    server_fd = socket(AF_INET,
                       SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);

    if (server_fd == -1) {
        perror("socket");
        return EXIT_FAILURE;
    }

    int opt = 1;
    if (setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR,
                   &opt, sizeof(opt)) == -1) {
        perror("setsockopt");
        close(server_fd);
        return EXIT_FAILURE;
    }

    memset(&server_addr, 0, sizeof(server_addr));
    server_addr.sin_family = AF_INET;
    server_addr.sin_addr.s_addr = htonl(INADDR_ANY);
    server_addr.sin_port = htons(PORT);

    // 2. Bind address and port
    if (bind(server_fd, (struct sockaddr *)&server_addr,
             sizeof(server_addr)) == -1) {
        perror("bind");
        close(server_fd);
        return EXIT_FAILURE;
    }

    // 3. Start listening
    if (listen(server_fd, BACKLOG) == -1) {
        perror("listen");
        close(server_fd);
        return EXIT_FAILURE;
    }

    // 4. Create epoll instance
    epoll_fd = epoll_create1(EPOLL_CLOEXEC);

    if (epoll_fd == -1) {
        perror("epoll_create1");
        close(server_fd);
        return EXIT_FAILURE;
    }

    // 5. Register listener with epoll
    memset(&event, 0, sizeof(event));
    event.events = EPOLLIN | EPOLLET;
    event.data.fd = server_fd;

    if (epoll_ctl(epoll_fd, EPOLL_CTL_ADD,
                  server_fd, &event) == -1) {
        perror("epoll_ctl listener");
        close(epoll_fd);
        close(server_fd);
        return EXIT_FAILURE;
    }

    printf("================================\n");
    printf("        CHATCORE SERVER         \n");
    printf("================================\n");
    printf("Listening on port %d\n", PORT);
    printf("Using Linux epoll event loop\n");

    // 6. Main event loop
    while (1) {
        int count = epoll_wait(epoll_fd, events,
                               MAX_EVENTS, -1);

        if (count == -1) {
            if (errno == EINTR)
                continue;

            perror("epoll_wait");
            break;
        }

        for (int i = 0; i < count; i++) {
            int fd = events[i].data.fd;

            // 7. Accept all pending clients
            if (fd == server_fd) {
                while (1) {
                    struct sockaddr_in client_addr;
                    socklen_t addr_len = sizeof(client_addr);

                    int client_fd = accept4(
                        server_fd,
                        (struct sockaddr *)&client_addr,
                        &addr_len,
                        SOCK_NONBLOCK | SOCK_CLOEXEC
                    );

                    if (client_fd == -1) {
                        if (errno == EAGAIN ||
                            errno == EWOULDBLOCK)
                            break;

                        if (errno == EINTR)
                            continue;

                        perror("accept4");
                        break;
                    }

                    memset(&event, 0, sizeof(event));
                    event.events = EPOLLIN | EPOLLONESHOT;
                    event.data.fd = client_fd;

                    if (epoll_ctl(epoll_fd, EPOLL_CTL_ADD,
                                  client_fd, &event) == -1) {
                        perror("epoll_ctl client");
                        close(client_fd);
                        continue;
                    }

                    printf("Client connected: %s:%d\n",
                           inet_ntoa(client_addr.sin_addr),
                           ntohs(client_addr.sin_port));
                }
            }

            // 8. Handle client data
            else {
                int close_client = 0;

                while (1) {
                    char buffer[BUFFER_SIZE];

                    ssize_t bytes = recv(fd, buffer,
                                         sizeof(buffer) - 1, 0);

                    if (bytes > 0) {
                        buffer[bytes] = '\0';
                        printf("Client %d sent: %s\n",
                               fd, buffer);
                        continue;
                    }

                    if (bytes == 0) {
                        close_client = 1;
                        break;
                    }

                    if (errno == EINTR)
                        continue;

                    if (errno == EAGAIN ||
                        errno == EWOULDBLOCK)
                        break;

                    perror("recv");
                    close_client = 1;
                    break;
                }

                if (events[i].events & (EPOLLERR | EPOLLHUP))
                    close_client = 1;

                if (close_client) {
                    printf("Client disconnected: %d\n", fd);
                    epoll_ctl(epoll_fd, EPOLL_CTL_DEL, fd, NULL);
                    close(fd);
                } else {
                    // 9. Rearm one-shot client event
                    event.events = EPOLLIN | EPOLLONESHOT;
                    event.data.fd = fd;

                    if (epoll_ctl(epoll_fd, EPOLL_CTL_MOD,
                                  fd, &event) == -1) {
                        perror("epoll_ctl rearm");
                        close(fd);
                    }
                }
            }
        }
    }

    close(epoll_fd);
    close(server_fd);

    return EXIT_SUCCESS;
}

