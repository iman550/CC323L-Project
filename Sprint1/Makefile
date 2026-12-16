
CC = gcc
CFLAGS = -Wall -Wextra -std=c11

TARGET = chatcore_server
SOURCE = server.c

all: $(TARGET)

$(TARGET): $(SOURCE)
	$(CC) $(CFLAGS) $(SOURCE) -o $(TARGET)

clean:
	rm -f $(TARGET)

.PHONY: all clean

