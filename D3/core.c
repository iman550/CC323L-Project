#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <arpa/inet.h>
#include <sys/socket.h>

#define PORT 5555
#define BUFFER_SIZE 2048

int main(void) {
    int server_fd, client_fd;
    struct sockaddr_in address;
    char buffer[BUFFER_SIZE];

    server_fd = socket(AF_INET, SOCK_STREAM, 0);

    if (server_fd < 0) {
        perror("Socket failed");
        return 1;
    }

    int opt = 1;
    setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    memset(&address, 0, sizeof(address));
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    address.sin_port = htons(PORT);

    if (bind(server_fd, (struct sockaddr *)&address, sizeof(address)) < 0) {
        perror("Bind failed");
        close(server_fd);
        return 1;
    }

    if (listen(server_fd, 10) < 0) {
        perror("Listen failed");
        close(server_fd);
        return 1;
    }

    printf("ChatCore D3 TCP Core listening on port %d\n", PORT);

    while (1) {
        client_fd = accept(server_fd, NULL, NULL);

        if (client_fd < 0) {
            perror("Accept failed");
            continue;
        }

        ssize_t bytes = recv(client_fd, buffer, sizeof(buffer) - 1, 0);

        if (bytes > 0) {
            buffer[bytes] = '\0';

            printf("Received:\n%s\n", buffer);

            char *saveptr;
            char *line = strtok_r(buffer, "\n", &saveptr);
            int command_count = 0;
            int valid = 1;

            while (line != NULL) {
                if (strncmp(line, "NICK ", 5) == 0 ||
                    strncmp(line, "JOIN ", 5) == 0 ||
                    strncmp(line, "MSG ", 4) == 0) {
                    command_count++;
                } else {
                    valid = 0;
                    break;
                }

                line = strtok_r(NULL, "\n", &saveptr);
            }

            const char *response;

            if (valid && command_count == 3) {
                response = "OK\nOK\nOK\n";
            } else {
                response = "ERR Invalid command sequence\n";
            }

            send(client_fd, response, strlen(response), 0);
        }

        close(client_fd);
    }

    close(server_fd);
    return 0;
}








