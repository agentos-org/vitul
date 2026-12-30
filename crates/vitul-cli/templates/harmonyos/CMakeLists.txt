cmake_minimum_required(VERSION 3.5.0)
project(vitul)
add_library(vitul SHARED bridge.cpp)
target_compile_features(vitul PRIVATE cxx_std_17)
target_link_libraries(vitul PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/libvitul_harmonyos.a"
    libace_napi.z.so dl m
)
# Rust symbols are internal. Only the constructor registers the Node-API module.
set_target_properties(vitul PROPERTIES LINK_FLAGS "-Wl,--exclude-libs,ALL")
